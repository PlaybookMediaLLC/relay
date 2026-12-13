import { createMiddleware } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import { waitUntil } from "cloudflare:workers";
import { shouldCaptureAppErrorCode } from "@/shared/error-codes";
import { getAuth } from "@/lib/auth";
import { AppError, asAppError, toClientError } from "@/server/lib/errors";
import { logError, logWarn } from "@/server/lib/logger";
import { captureServerError } from "@/server/lib/posthog";
import { runWithRequestContext } from "@/server/lib/requestContext";
import { isHostedServerAuthMode } from "@/server/lib/runtime-env";
import { getRequestCorrelationId, withSpan } from "@/server/lib/tracing";

// This middleware wraps ensureUserMiddleware, so the resolved user context isn't
// in scope when a downstream handler throws. Re-read the session instead — but
// not via resolveHostedContext, which can create an organization as a side
// effect. disableRefresh keeps this a pure read: it runs inside waitUntil, where
// a refreshed Set-Cookie is discarded anyway. Any throw here would drop the whole
// exception report, so every failure degrades to an anonymous capture.
async function resolveErrorDistinctId(
  headers: Headers,
): Promise<string | undefined> {
  if (!(await isHostedServerAuthMode())) return undefined;
  try {
    const session = await getAuth().api.getSession({
      headers,
      query: { disableRefresh: true },
    });
    if (session?.user?.analyticsOptedOut === true) return undefined;
    return session?.user?.id;
  } catch {
    return undefined;
  }
}

// TanStack's serverFn validator throws a plain Error whose message is the
// JSON-serialized standard-schema issue list. Treat those as input validation,
// not server faults.
function isValidatorError(error: Error): boolean {
  if (!error.message.startsWith("[")) return false;
  try {
    const issues: unknown = JSON.parse(error.message);
    if (!Array.isArray(issues) || issues.length === 0) return false;
    return issues.every(
      (issue: unknown) =>
        typeof issue === "object" &&
        issue !== null &&
        "message" in issue &&
        typeof issue.message === "string",
    );
  } catch {
    return false;
  }
}

export const errorHandlingMiddleware = createMiddleware({
  type: "function",
}).server(async (c) => {
  const { next } = c;
  const startedAt = Date.now();
  let request: Request | undefined;
  let pathname: string | undefined;
  try {
    request = getRequest();
    pathname = new URL(request.url).pathname;
  } catch {
    // Non-request contexts (unit tests) skip request metadata.
  }

  const requestId = request ? getRequestCorrelationId(request) : undefined;
  const cfRay = request?.headers.get("cf-ray") ?? undefined;

  return runWithRequestContext(
    {
      requestId,
      cfRay,
      route: pathname,
      method: request?.method,
      surface: "server_function",
    },
    () =>
      withSpan(
        "server.function",
        {
          "http.request.method": request?.method,
          "url.path": pathname,
          "cloudflare.ray_id": cfRay,
        },
        async (span) => {
          try {
            const result = await next();
            const durationMs = Date.now() - startedAt;
            span?.setAttribute("relay.duration_ms", durationMs);
            if (durationMs >= 2_000) {
              span?.setAttribute("relay.slow_request", true);
              logWarn("server.function.slow", { durationMs });
            }
            return result;
          } catch (error) {
            if (!(error instanceof Error)) {
              throw new Error("INTERNAL_ERROR", { cause: error });
            }

            const durationMs = Date.now() - startedAt;
            const appError = isValidatorError(error)
              ? new AppError("VALIDATION_ERROR")
              : asAppError(error);
            span?.setAttribute("relay.duration_ms", durationMs);

            if (shouldCaptureAppErrorCode(appError?.code)) {
              const req = request ?? getRequest();
              const url = new URL(req.url);

              // Structured log omits `appError.details` so customer/provider
              // payloads never leak when OTEL_LOGS_ENABLED ships logs to Axiom.
              logError("server.function.error", error, {
                requestId: getRequestCorrelationId(req),
                method: req.method,
                route: url.pathname,
                durationMs,
              });
              const properties = {
                errorCode: appError?.code ?? "INTERNAL_ERROR",
                method: req.method,
                path: url.pathname,
              };
              waitUntil(
                resolveErrorDistinctId(req.headers).then((distinctId) =>
                  captureServerError(error, properties, distinctId),
                ),
              );
            }

            throw toClientError(appError ?? error);
          }
        },
      ),
  );
});
