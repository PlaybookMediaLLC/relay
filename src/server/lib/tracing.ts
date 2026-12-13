import { asAppError } from "@/server/lib/errors";

export type SpanAttributeValue = string | number | boolean;

export type TraceSpan = {
  setAttribute(key: string, value: SpanAttributeValue): void;
};

type CloudflareTracing = {
  enterSpan<T>(name: string, callback: (span: TraceSpan) => T): T;
};

export type SpanAttributes = Readonly<
  Record<string, SpanAttributeValue | undefined>
>;

let tracingApi: CloudflareTracing | undefined;
let loadPromise: Promise<void> | undefined;

const hasTracing = (
  workers: object,
): workers is { tracing: CloudflareTracing } => "tracing" in workers;

/**
 * Loads the Cloudflare Workers `tracing` API once per isolate. Safe no-op in
 * unit tests and standalone runtimes where `cloudflare:workers` has no tracing
 * export.
 */
export function preloadTracing(): Promise<void> {
  loadPromise ??= import("cloudflare:workers").then(
    (workers: object) => {
      if (hasTracing(workers)) {
        tracingApi = workers.tracing;
      }
    },
    () => {},
  );
  return loadPromise;
}

/** Returns a safe error type/code for OTEL spans without ever quoting messages. */
export function safeSpanErrorType(error: unknown): string {
  const appError = asAppError(error);
  if (appError) return appError.code;
  const code: unknown = Reflect.get(Object(error), "code");
  if (typeof code === "string" && code.length > 0) return code;
  return error instanceof Error ? error.name : "unknown";
}

/** Extracts a low-cardinality request correlation identifier from headers. */
export function getRequestCorrelationId(request: Request): string | undefined {
  const cfRay = request.headers.get("cf-ray")?.trim();
  if (cfRay) return cfRay;
  const reqId = request.headers.get("x-request-id")?.trim();
  return reqId || undefined;
}

function applyAttributes(span: TraceSpan, attributes: SpanAttributes): void {
  for (const [key, value] of Object.entries(attributes)) {
    if (value !== undefined) {
      span.setAttribute(key, value);
    }
  }
}

/**
 * Runs `fn` inside a Cloudflare Workers OpenTelemetry span when the runtime
 * supports `cloudflare:workers` tracing. Never records raw error messages to
 * prevent customer content from leaking into Axiom.
 */
export async function withSpan<T>(
  name: string,
  attributes: SpanAttributes,
  fn: (span?: TraceSpan) => Promise<T> | T,
): Promise<T> {
  if (!tracingApi) {
    await preloadTracing();
  }
  if (!tracingApi) {
    return fn();
  }
  return tracingApi.enterSpan(name, async (span) => {
    applyAttributes(span, attributes);
    try {
      return await fn(span);
    } catch (error) {
      span.setAttribute("error.type", safeSpanErrorType(error));
      throw error;
    }
  });
}

/**
 * Synchronous-start variant used by `traceQuery` so callers that expect a
 * synchronous fallback on the very first isolate call keep working even if
 * `preloadTracing()` has not settled yet.
 */
export function withSpanIfLoaded<T>(
  name: string,
  attributes: SpanAttributes,
  fn: (span?: TraceSpan) => Promise<T>,
): Promise<T> {
  void preloadTracing();
  if (!tracingApi) {
    return fn();
  }
  return tracingApi.enterSpan(name, async (span) => {
    applyAttributes(span, attributes);
    try {
      return await fn(span);
    } catch (error) {
      span.setAttribute("error.type", safeSpanErrorType(error));
      throw error;
    }
  });
}
