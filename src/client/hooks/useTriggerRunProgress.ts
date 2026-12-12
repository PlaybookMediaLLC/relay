import { useEffect, useState } from "react";
import { z } from "zod";

const DEFAULT_TRIGGER_API_URL = "https://api.trigger.dev";

const runStateSchema = z.object({
  status: z.string(),
  metadata: z
    .object({
      stage: z.string().optional(),
    })
    .passthrough()
    .optional(),
});

type TriggerRunRef = {
  runId: string;
  publicAccessToken: string | null;
};

type TriggerRunProgress = {
  status: "idle" | "running" | "completed" | "failed" | "unavailable";
  stage: string | null;
};

const TERMINAL_SUCCESS = new Set(["COMPLETED"]);
const TERMINAL_FAILURE = new Set([
  "FAILED",
  "CANCELED",
  "CRASHED",
  "SYSTEM_FAILURE",
  "EXPIRED",
  "TIMED_OUT",
  "INTERRUPTED",
]);

async function fetchRunState(
  runId: string,
  token: string,
  signal: AbortSignal,
) {
  try {
    const response = await fetch(
      `${DEFAULT_TRIGGER_API_URL}/api/v3/runs/${encodeURIComponent(runId)}`,
      {
        headers: { authorization: `Bearer ${token}` },
        signal: AbortSignal.any([signal, AbortSignal.timeout(10000)]),
      },
    );
    if (!response.ok) return null;
    const parsed = runStateSchema.safeParse(
      await response.json().catch(() => null),
    );
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

/**
 * Polls a single Trigger.dev run using its short-lived read-only public token
 * and notifies the caller once the background task settles.
 */
export function useTriggerRunProgress(
  run: TriggerRunRef | null | undefined,
  onSettled?: () => void,
): TriggerRunProgress {
  const [state, setState] = useState<TriggerRunProgress>({
    status: "idle",
    stage: null,
  });

  useEffect(() => {
    if (!run?.runId || !run.publicAccessToken) {
      setState({ status: run?.runId ? "unavailable" : "idle", stage: null });
      return;
    }
    const token = run.publicAccessToken;
    const runId = run.runId;
    const controller = new AbortController();
    setState({ status: "running", stage: "queued" });

    async function poll() {
      let failures = 0;
      while (!controller.signal.aborted) {
        const data = await fetchRunState(runId, token, controller.signal);
        if (controller.signal.aborted) return;
        if (data) {
          failures = 0;
          const stage = data.metadata?.stage ?? null;
          if (TERMINAL_SUCCESS.has(data.status)) {
            setState({ status: "completed", stage: stage ?? "completed" });
            onSettled?.();
            return;
          }
          if (TERMINAL_FAILURE.has(data.status)) {
            setState({ status: "failed", stage: stage ?? "failed" });
            onSettled?.();
            return;
          }
          setState({ status: "running", stage: stage ?? "running" });
        } else if (++failures >= 3) {
          setState({ status: "unavailable", stage: null });
          onSettled?.();
          return;
        }
        await new Promise((resolve) => setTimeout(resolve, 2500));
      }
    }

    void poll();
    return () => {
      controller.abort();
    };
  }, [run?.runId, run?.publicAccessToken, onSettled]);

  return state;
}
