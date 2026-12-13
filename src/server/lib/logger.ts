import { asAppError, describeError } from "@/server/lib/errors";
import { getRequestContext } from "@/server/lib/requestContext";
import type { ErrorCode } from "@/shared/error-codes";

export type LogLevel = "info" | "warn" | "error";

export type ErrorCategory =
  | "auth"
  | "billing"
  | "validation"
  | "rate_limit"
  | "not_found"
  | "conflict"
  | "upstream"
  | "database"
  | "timeout"
  | "internal";

export interface ClassifiedError {
  readonly errorCode: string;
  readonly errorName: string;
  readonly errorCategory: ErrorCategory;
  readonly retryable: boolean;
  readonly causeChain: string;
  readonly topFrame?: string;
}

export interface StructuredLogMeta {
  readonly requestId?: string;
  readonly cfRay?: string;
  readonly organizationId?: string;
  readonly projectId?: string;
  readonly userId?: string;
  readonly surface?: string;
  readonly workflow?: string;
  readonly instanceId?: string;
  readonly route?: string;
  readonly method?: string;
  readonly status?: number;
  readonly durationMs?: number;
  readonly slowRequest?: boolean;
  readonly [key: string]: string | number | boolean | null | undefined;
}

const PG_TRANSIENT_PREFIXES = ["08", "40", "57"];

function categoryForAppCode(code: ErrorCode): {
  category: ErrorCategory;
  retryable: boolean;
} {
  switch (code) {
    case "UNAUTHENTICATED":
    case "FORBIDDEN":
    case "AUTH_CONFIG_MISSING":
    case "DATAFORSEO_AUTH_FAILED":
      return { category: "auth", retryable: false };
    case "PAYMENT_REQUIRED":
    case "PAYMENT_METHOD_REQUIRED":
    case "PAYMENT_ACTION_REQUIRED":
    case "INSUFFICIENT_CREDITS":
    case "SPEND_LIMIT_REACHED":
    case "BACKLINKS_BILLING_ISSUE":
    case "AI_SEARCH_BILLING_ISSUE":
      return { category: "billing", retryable: false };
    case "VALIDATION_ERROR":
    case "INVALID_PATH_PATTERN":
    case "UNKNOWN_LOCATION":
    case "CRAWL_TARGET_BLOCKED":
    case "AUDIT_PAGE_LIMIT_EXCEEDED":
      return { category: "validation", retryable: false };
    case "RATE_LIMITED":
    case "AUDIT_CAPACITY_REACHED":
    case "SUBREQUEST_LIMIT":
      return { category: "rate_limit", retryable: true };
    case "NOT_FOUND":
      return { category: "not_found", retryable: false };
    case "CONFLICT":
    case "AUDIT_ALREADY_RUNNING":
      return { category: "conflict", retryable: false };
    case "UPSTREAM_UNAVAILABLE":
    case "AUDIT_RENDERING_UNAVAILABLE":
    case "DATAFORSEO_NOT_CONFIGURED":
    case "AI_VISIBILITY_ERROR":
      return { category: "upstream", retryable: true };
    case "INTERNAL_ERROR":
      return { category: "internal", retryable: false };
  }
}

function buildCauseChain(error: unknown, depth = 0): string {
  if (!(error instanceof Error)) return typeof error;
  const code = asAppError(error)?.code ?? extractRawCode(error);
  const label = code ? `${error.name}(${code})` : error.name;
  if (error.cause !== undefined && depth < 4) {
    return `${label} <- ${buildCauseChain(error.cause, depth + 1)}`;
  }
  return label;
}

function extractRawCode(error: unknown): string | undefined {
  if (error === null || error === undefined) return undefined;
  const code: unknown = Reflect.get(Object(error), "code");
  return typeof code === "string" && code.length > 0 ? code : undefined;
}

function extractTopAppFrame(error: unknown): string | undefined {
  if (!(error instanceof Error) || !error.stack) return undefined;
  for (const line of error.stack.split("\n").slice(1)) {
    const match = /.*\/((?:src|trigger|deploy)\/[^\s):]+:\d+)/.exec(line);
    if (match?.[1]) return match[1];
  }
  return undefined;
}

/**
 * Classifies an error into low-cardinality triage attributes (category, code,
 * retryability, sanitized cause chain, and top source frame) without quoting
 * raw customer payloads or SQL values.
 */
export function classifyError(error: unknown): ClassifiedError {
  const appError = asAppError(error);
  const rawCode = extractRawCode(error);
  const errorName = error instanceof Error ? error.name : typeof error;
  const causeChain = buildCauseChain(error);
  const topFrame = extractTopAppFrame(error);

  if (appError) {
    const { category, retryable } = categoryForAppCode(appError.code);
    return {
      errorCode: appError.code,
      errorName,
      errorCategory: category,
      retryable,
      causeChain,
      topFrame,
    };
  }

  if (errorName === "TimeoutError" || errorName === "AbortError") {
    return {
      errorCode: rawCode ?? "TIMEOUT",
      errorName,
      errorCategory: "timeout",
      retryable: true,
      causeChain,
      topFrame,
    };
  }

  if (rawCode && /^[0-9A-Z]{5}$/.test(rawCode)) {
    const retryable = PG_TRANSIENT_PREFIXES.some((prefix) =>
      rawCode.startsWith(prefix),
    );
    return {
      errorCode: rawCode,
      errorName,
      errorCategory: "database",
      retryable,
      causeChain,
      topFrame,
    };
  }

  return {
    errorCode: rawCode ?? "INTERNAL_ERROR",
    errorName,
    errorCategory: "internal",
    retryable: false,
    causeChain,
    topFrame,
  };
}

function emit(
  level: LogLevel,
  event: string,
  meta: StructuredLogMeta = {},
): void {
  const ambient = getRequestContext();
  const payload = JSON.stringify({
    service: "relay",
    level,
    event,
    timestamp: new Date().toISOString(),
    ...ambient,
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
  const classified = classifyError(error);
  emit("error", event, {
    ...meta,
    errorCode: classified.errorCode,
    errorName: classified.errorName,
    errorCategory: classified.errorCategory,
    retryable: classified.retryable,
    causeChain: classified.causeChain,
    topFrame: classified.topFrame,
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
