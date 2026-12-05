import { createHmac } from "node:crypto";
import {
  AbortTaskRunError,
  batch,
  metadata,
  queue,
  schedules,
  task,
  type Queue,
} from "@trigger.dev/sdk";

// RFC-0008 5.3: tasks call the Relay Worker's signed internal endpoints.
// Payloads hold ids and window keys only; summaries hold counts.
type Item = {
  kind: string;
  projectId: string;
  scheduleId: string | null;
  windowKey: string;
  skipOpportunityRefresh?: boolean;
};
type RunPayload = Item;

type GithubWebhookPayload = {
  delivery: string;
  payload: unknown;
};

type AutumnWebhookPayload = {
  customerId: string;
};

type OnDemandPayload = {
  kind:
    | "run_performance_lab"
    | "detect_opportunities"
    | "index_docs"
    | "process_support"
    | "find_content_gaps";
  projectId: string;
  organizationId: string;
  userId: string;
  userEmail: string;
  role: string;
  opportunityId?: string;
  domains?: string[];
  confirmedCredits?: number;
};

const BATCH_TRIGGER_CHUNK_SIZE = 100;

/** Signs `{timestamp}.{body}` with GROWTH_JOBS_SECRET and posts it. */
async function callWorker(
  path: string,
  body: object,
  timeoutMs = 110_000,
): Promise<Response> {
  const timestamp = String(Math.floor(Date.now() / 1000));
  const raw = JSON.stringify(body);
  const signature = createHmac("sha256", process.env.GROWTH_JOBS_SECRET ?? "")
    .update(`${timestamp}.${raw}`)
    .digest("hex");
  return fetch(`${process.env.RELAY_INTERNAL_URL}${path}`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-relay-timestamp": timestamp,
      "x-relay-signature": signature,
    },
    body: raw,
    signal: AbortSignal.timeout(timeoutMs),
  });
}

function workerTimeoutMs(maxDurationSeconds: number): number {
  return Math.max(30, Math.min(maxDurationSeconds - 10, 290)) * 1000;
}

function isFatalClientError(status: number): boolean {
  return status >= 400 && status < 500 && status !== 408 && status !== 429;
}

const BACKOFF = {
  minTimeoutInMs: 10_000,
  maxTimeoutInMs: 300_000,
  factor: 4,
  randomize: true,
};

// Named Trigger.dev v4 queues bound provider fan-out and protect Hyperdrive's
// 30-connection Postgres pool during scheduled bursts.
const providerGscQueue = queue({
  name: "provider-gsc",
  concurrencyLimit: 10,
});
const providerGithubQueue = queue({
  name: "provider-github",
  concurrencyLimit: 8,
});
const providerStripeQueue = queue({
  name: "provider-stripe",
  concurrencyLimit: 5,
});
const relayDbHeavyQueue = queue({
  name: "relay-db-heavy",
  concurrencyLimit: 12,
});

function growthTask(
  id: string,
  maxDuration: number,
  maxAttempts: number,
  taskQueue: Queue,
) {
  return task({
    id,
    maxDuration,
    queue: taskQueue,
    retry: { maxAttempts, ...BACKOFF },
    run: async (payload: RunPayload, { ctx }) => {
      const response = await callWorker(
        "/api/internal/growth/run",
        {
          ...payload,
          triggerRunId: ctx.run.id,
          attempt: ctx.attempt.number,
          maxAttempts,
        },
        workerTimeoutMs(maxDuration),
      );
      const result: unknown = await response.json().catch(() => null);
      if (isFatalClientError(response.status)) {
        throw new AbortTaskRunError(JSON.stringify(result));
      }
      if (!response.ok) throw new Error(`Relay answered ${response.status}.`);
      return result;
    },
  });
}

export const opportunityRefresh = growthTask(
  "opportunity-refresh",
  300,
  3,
  providerGscQueue,
);
export const measurementRefresh = growthTask(
  "measurement-refresh",
  300,
  3,
  providerGscQueue,
);
export const deploymentCheck = growthTask(
  "deployment-check",
  180,
  3,
  providerGithubQueue,
);
export const trafficWatch = growthTask(
  "traffic-watch",
  120,
  3,
  providerGscQueue,
);
export const recommendationRecheck = growthTask(
  "recommendation-recheck",
  60,
  2,
  providerGscQueue,
);
export const auditFollowup = growthTask(
  "audit-followup",
  180,
  3,
  relayDbHeavyQueue,
);
export const cwvRefresh = growthTask("cwv-refresh", 180, 3, relayDbHeavyQueue);
export const revenueSync = growthTask(
  "revenue-sync",
  300,
  3,
  providerStripeQueue,
);
export const docsIndex = growthTask("docs-index", 300, 3, providerGithubQueue);
export const supportTopics = growthTask(
  "support-topics",
  300,
  3,
  providerGithubQueue,
);

/**
 * Composes opportunity refresh as a child Trigger.dev run before generating
 * the weekly cycle so the refresh never competes with the cycle HTTP timeout.
 */
export const weeklyCycle = task({
  id: "weekly-cycle",
  maxDuration: 300,
  queue: relayDbHeavyQueue,
  retry: { maxAttempts: 3, ...BACKOFF },
  run: async (payload: RunPayload, { ctx }) => {
    await opportunityRefresh
      .triggerAndWait(
        {
          kind: "opportunity_refresh",
          projectId: payload.projectId,
          scheduleId: null,
          windowKey: payload.windowKey,
        },
        {
          concurrencyKey: payload.projectId,
          idempotencyKey: `opportunity_refresh:${payload.projectId}:${payload.windowKey}`,
          idempotencyKeyTTL: "7d",
        },
      )
      .catch(() => null);
    const response = await callWorker(
      "/api/internal/growth/run",
      {
        ...payload,
        skipOpportunityRefresh: true,
        triggerRunId: ctx.run.id,
        attempt: ctx.attempt.number,
        maxAttempts: 3,
      },
      workerTimeoutMs(300),
    );
    const result: unknown = await response.json().catch(() => null);
    if (isFatalClientError(response.status)) {
      throw new AbortTaskRunError(JSON.stringify(result));
    }
    if (!response.ok) throw new Error(`Relay answered ${response.status}.`);
    return result;
  },
});

const TASK_IDS: Record<string, string> = {
  opportunity_refresh: "opportunity-refresh",
  measurement_refresh: "measurement-refresh",
  deployment_check: "deployment-check",
  traffic_watch: "traffic-watch",
  recommendation_recheck: "recommendation-recheck",
  audit_followup: "audit-followup",
  cwv_refresh: "cwv-refresh",
  revenue_sync: "revenue-sync",
  docs_index: "docs-index",
  support_topics: "support-topics",
  weekly_cycle: "weekly-cycle",
};

/** Every 15 minutes: ask what is due and start one child run per item. */
export const growthDispatch = schedules.task({
  id: "growth-dispatch",
  cron: "*/15 * * * *",
  maxDuration: 120,
  queue: { concurrencyLimit: 1 },
  retry: { maxAttempts: 2, ...BACKOFF },
  run: async () => {
    const response = await callWorker(
      "/api/internal/growth/due",
      {},
      workerTimeoutMs(120),
    );
    if (!response.ok) throw new Error(`Relay answered ${response.status}.`);
    const { items } = await response.json<{ items: Item[] }>();
    const runs = items.flatMap((item) => {
      const id = TASK_IDS[item.kind];
      return id
        ? [
            {
              id,
              payload: item,
              options: {
                concurrencyKey: item.projectId,
                // A second dispatch of the same window starts no new run.
                idempotencyKey: `${item.kind}:${item.projectId}:${item.windowKey}`,
                idempotencyKeyTTL: "7d",
              },
            },
          ]
        : [];
    });
    for (let i = 0; i < runs.length; i += BATCH_TRIGGER_CHUNK_SIZE) {
      await batch.trigger(runs.slice(i, i + BATCH_TRIGGER_CHUNK_SIZE));
    }
    return { dispatched: runs.length };
  },
});

/** Daily at 08:00 UTC: send paginated email digests in Trigger.dev mode. */
export const emailDigest = schedules.task({
  id: "email-digest",
  cron: "0 8 * * *",
  maxDuration: 240,
  queue: { concurrencyLimit: 1 },
  retry: { maxAttempts: 2, ...BACKOFF },
  run: async () => {
    let totalSent = 0;
    let afterId: string | undefined;
    for (let page = 0; page < 20; page++) {
      const response = await callWorker(
        "/api/internal/growth/digests",
        { afterId },
        60_000,
      );
      if (isFatalClientError(response.status)) {
        throw new AbortTaskRunError(`Relay answered ${response.status}.`);
      }
      if (!response.ok) throw new Error(`Relay answered ${response.status}.`);
      const data = await response.json<{
        sent: number;
        hasMore: boolean;
        nextCursor?: string | null;
      }>();
      totalSent += data.sent;
      if (!data.hasMore || !data.nextCursor) break;
      afterId = data.nextCursor;
    }
    return { sent: totalSent };
  },
});

/** RFC-0009: every 15 minutes, retry credit settlements that failed. */
export const spendReconcile = schedules.task({
  id: "spend-reconcile",
  cron: "*/15 * * * *",
  maxDuration: 120,
  queue: { concurrencyLimit: 1 },
  retry: { maxAttempts: 2, ...BACKOFF },
  run: async () => {
    const response = await callWorker(
      "/api/internal/billing/reconcile",
      {},
      workerTimeoutMs(120),
    );
    if (!response.ok) throw new Error(`Relay answered ${response.status}.`);
    return response.json();
  },
});

/** Daily: delete job history older than 180 days. */
export const growthRetention = schedules.task({
  id: "growth-retention",
  cron: "30 3 * * *",
  maxDuration: 120,
  queue: { concurrencyLimit: 1 },
  retry: { maxAttempts: 2, ...BACKOFF },
  run: async () => {
    const response = await callWorker(
      "/api/internal/growth/retention",
      {},
      workerTimeoutMs(120),
    );
    if (!response.ok) throw new Error(`Relay answered ${response.status}.`);
    return response.json();
  },
});

/** Debounced GitHub App deployment_status webhook processor. */
export const githubAppWebhook = task({
  id: "github-app-webhook",
  maxDuration: 120,
  queue: providerGithubQueue,
  retry: { maxAttempts: 3, ...BACKOFF },
  run: async (payload: GithubWebhookPayload) => {
    const response = await callWorker(
      "/api/internal/webhooks/github-app",
      payload,
      workerTimeoutMs(120),
    );
    const result: unknown = await response.json().catch(() => null);
    if (isFatalClientError(response.status)) {
      throw new AbortTaskRunError(JSON.stringify(result));
    }
    if (!response.ok) throw new Error(`Relay answered ${response.status}.`);
    return result;
  },
});

/** Debounced Autumn billing.updated customer status sync. */
export const autumnWebhook = task({
  id: "autumn-webhook",
  maxDuration: 60,
  queue: relayDbHeavyQueue,
  retry: { maxAttempts: 3, ...BACKOFF },
  run: async (payload: AutumnWebhookPayload) => {
    const response = await callWorker(
      "/api/internal/webhooks/autumn",
      payload,
      workerTimeoutMs(60),
    );
    const result: unknown = await response.json().catch(() => null);
    if (isFatalClientError(response.status)) {
      throw new AbortTaskRunError(JSON.stringify(result));
    }
    if (!response.ok) throw new Error(`Relay answered ${response.status}.`);
    return result;
  },
});

/** On-demand heavy user-triggered jobs with Trigger.dev Realtime metadata. */
export const ondemandProjectJob = task({
  id: "ondemand-project-job",
  maxDuration: 300,
  queue: relayDbHeavyQueue,
  retry: { maxAttempts: 2, ...BACKOFF },
  run: async (payload: OnDemandPayload) => {
    metadata.set("stage", "running");
    metadata.set("kind", payload.kind);
    const response = await callWorker(
      "/api/internal/growth/ondemand",
      payload,
      workerTimeoutMs(300),
    );
    const result: unknown = await response.json().catch(() => null);
    if (isFatalClientError(response.status)) {
      metadata.set("stage", "failed");
      throw new AbortTaskRunError(JSON.stringify(result));
    }
    if (!response.ok) {
      metadata.set("stage", "failed");
      throw new Error(`Relay answered ${response.status}.`);
    }
    metadata.set("stage", "completed");
    return result;
  },
});
