import { asAppError, describeError } from "@/server/lib/errors";

export type LogLevel = "info" | "warn" | "error";

export interface StructuredLogMeta {
  readonly requestId?: string;
  readonly organizationId?: string;
  readonly projectId?: string;
  readonly workflow?: string;
  readonly instanceId?: string;
  readonly route?: string;
  readonly method?: string;
  readonly status?: number;
  readonly durationMs?: number;
  readonly [key: string]: string | number | boolean | null | undefined;
}

function emit(
  level: LogLevel,
  event: string,
  meta: StructuredLogMeta = {},
): void {
  const payload = JSON.stringify({
    level,
    event,
    timestamp: new Date().toISOString(),
    ...meta,
  });
  if (level === "error") {
    console.error(payload);
  } else if (level === "warn") {
    console.warn(payload);
  } else {
    console.info(payload);
  }
}

export function logInfo(event: string, meta?: StructuredLogMeta): void {
  emit("info", event, meta);
}

export function logWarn(event: string, meta?: StructuredLogMeta): void {
  emit("warn", event, meta);
}

export function logError(
  event: string,
  error: unknown,
  meta: StructuredLogMeta = {},
): void {
  const appError = asAppError(error);
  emit("error", event, {
    ...meta,
    errorCode: appError?.code ?? "INTERNAL_ERROR",
    errorName: error instanceof Error ? error.name : typeof error,
    safeDetail: describeError(error),
  });
}

/**
 * Replaces silent `.catch(() => null)` on background work so production faults
 * emit structured logs AND reach error tracking.
 */
export async function logBackgroundError(
  event: string,
  error: unknown,
  meta: StructuredLogMeta = {},
): Promise<void> {
  logError(event, error, meta);
  const props: Record<string, string | undefined> = { event };
  for (const [key, value] of Object.entries(meta)) {
    if (value !== undefined && value !== null) {
      props[key] = String(value);
    }
  }
  const { captureServerError } = await import("@/server/lib/posthog");
  await captureServerError(error, props);
}
