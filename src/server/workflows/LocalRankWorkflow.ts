import {
  WorkflowEntrypoint,
  type WorkflowEvent,
  type WorkflowStep,
} from "cloudflare:workers";
import type { BillingCustomerContext } from "@/server/billing/subscription";
import {
  failLocalPoints,
  finalizeLocalCheck,
  prepareLocalCheck,
  searchLocalPoints,
} from "@/server/features/local-seo/services/localSeoCollection";
import { pgStep } from "./pgStep";
import { yieldingStep } from "./yieldingStep";
import { AppError, describeError } from "@/server/lib/errors";
import { withWorkflowErrorBoundary } from "@/server/lib/errorBoundary"; // playbook-seam
import { localRankPayloadSchema } from "@/server/workflows/payloadSchemas"; // playbook-seam

type LocalRankPayload = {
  checkId: string;
  customer: BillingCustomerContext;
};
// Room for a credit hold and settle that each wait out an Autumn outage
// (untilAutumnAnswers) around the searches.
const ONCE = {
  retries: { limit: 0, delay: "1 second" as const },
  timeout: "5 minutes" as const,
};
// A Worker keeps six outbound connections open at once, so one step's live
// searches run in a single wave (~3-5 s each).
const SEARCHES_PER_STEP = 6;

export class LocalRankWorkflow extends WorkflowEntrypoint<
  Env,
  LocalRankPayload
> {
  async run(event: WorkflowEvent<LocalRankPayload>, engineStep: WorkflowStep) {
    const step = yieldingStep(engineStep);
    const parsed = localRankPayloadSchema.safeParse(event.payload);
    if (!parsed.success) {
      throw new AppError(
        "VALIDATION_ERROR",
        "Invalid LocalRankWorkflow payload",
      );
    }
    const { checkId, customer } = event.payload;
    const projectId = customer.projectId;
    if (!projectId) return;
    await withWorkflowErrorBoundary(
      "LocalRankWorkflow",
      event.instanceId,
      async () => {
        try {
          const plans = await pgStep(step, "prepare", undefined, () =>
            prepareLocalCheck(projectId, checkId),
          );
          // playbook-seam: run up to 2 search steps concurrently across grid chunks
          const STEP_WAVE_CONCURRENCY = 2;
          const chunks = plans.flatMap((plan) => {
            const list: Array<{
              plan: (typeof plans)[number];
              offset: number;
              points: (typeof plan.points)[number][];
            }> = [];
            for (
              let offset = 0;
              offset < plan.points.length;
              offset += SEARCHES_PER_STEP
            ) {
              list.push({
                plan,
                offset,
                points: plan.points.slice(offset, offset + SEARCHES_PER_STEP),
              });
            }
            return list;
          });
          for (let i = 0; i < chunks.length; i += STEP_WAVE_CONCURRENCY) {
            const wave = chunks.slice(i, i + STEP_WAVE_CONCURRENCY);
            await Promise.all(
              wave.map(async ({ plan, offset, points }) => {
                try {
                  // Paid searches run once; a failed step fails its points instead
                  // of buying the same searches again.
                  await pgStep(
                    step,
                    `search-${plan.scanId}-${offset}`,
                    ONCE,
                    () => searchLocalPoints(plan, points, customer),
                  );
                } catch (error) {
                  console.error(
                    `[local-seo] keyword ${plan.scanId} points ${offset}+ failed:`,
                    error,
                  );
                  await pgStep(
                    step,
                    `fail-${plan.scanId}-${offset}`,
                    undefined,
                    () => failLocalPoints(points),
                  );
                }
              }),
            );
          }
          await pgStep(step, "complete", undefined, () =>
            finalizeLocalCheck(projectId, checkId),
          );
        } catch (error) {
          console.error(
            `[local-seo] check ${checkId} failed: ${describeError(error)}`,
            error,
          );
          await pgStep(step, "fail", undefined, () =>
            finalizeLocalCheck(
              projectId,
              checkId,
              "The check could not finish. Saved points remain available. Submitted searches may still use credits.",
            ),
          );
          // playbook-seam: rethrow after finalizing DB state so Cloudflare marks the run errored and error telemetry fires
          throw error;
        }
      },
      { organizationId: customer.organizationId, projectId },
    );
  }
}
