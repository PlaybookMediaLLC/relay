import { waitUntil } from "cloudflare:workers";
import {
  shouldCaptureAppErrorCode,
  type ErrorCode,
} from "@/shared/error-codes";
import { asAppError, toClientError } from "@/server/lib/errors";
import { logError, logInfo, logWarn } from "@/server/lib/logger";
import { captureServerError } from "@/server/lib/posthog";
import { getRequestCorrelationId, withSpan } from "@/server/lib/tracing";

function statusForAppErrorCode(code: ErrorCode | undefined): number {
  if (!code) return 500;
  switch (code) {
    case "VALIDATION_ERROR":
    case "INVALID_PATH_PATTERN":
    case "UNKNOWN_LOCATION":
    case "CRAWL_TARGET_BLOCKED":
    case "AUDIT_PAGE_LIMIT_EXCEEDED":
      return 400;
    case "UNAUTHENTICATED":
      return 401;
    case "PAYMENT_REQUIRED":
    case "PAYMENT_METHOD_REQUIRED":
    case "PAYMENT_ACTION_REQUIRED":
    case "INSUFFICIENT_CREDITS":
    case "SPEND_LIMIT_REACHED":
    case "BACKLINKS_BILLING_ISSUE":
    case "AI_SEARCH_BILLING_ISSUE":
      return 402;
    case "FORBIDDEN":
      return 403;
    case "NOT_FOUND":
      return 404;
    case "CONFLICT":
    case "AUDIT_ALREADY_RUNNING":
      return 409;
    case "RATE_LIMITED":
    case "AUDIT_CAPACITY_REACHED":
    case "SUBREQUEST_LIMIT":
      return 429;
    case "UPSTREAM_UNAVAILABLE":
    case "AUDIT_RENDERING_UNAVAILABLE":
    case "DATAFORSEO_NOT_CONFIGURED":
    case "DATAFORSEO_AUTH_FAILED":
    case "AUTH_CONFIG_MISSING":
      return 503;
    case "AI_VISIBILITY_ERROR":
    case "INTERNAL_ERROR":
      return 500;
  }
}

function captureAsync(promise: Promise<unknown>): void {
  try {
    waitUntil(promise);
  } catch {
    // Local/Vitest runtimes without Cloudflare waitUntil fall back to fire-and-forget.
    void promise.catch(() => {});
  }
}

/**
 * Wraps an API route handler so unhandled errors emit structured JSON logs,
 * reach PostHog error tracking, and return a safe JSON error response.
 */
export async function withApiErrorBoundary(
  request: Request,
  handler: () => Promise<Response>,
): Promise<Response> {
  const startMs = Date.now();
  const url = new URL(request.url);
  const requestId = getRequestCorrelationId(request);
  return withSpan(
    "api.route",
    {
      "http.request.method": request.method,
      "url.path": url.pathname,
      "cloudflare.ray_id": request.headers.get("cf-ray") ?? undefined,
    },
    async (span) => {
      try {
        const response = await handler();
        const durationMs = Date.now() - startMs;
        span?.setAttribute("http.response.status_code", response.status);
        span?.setAttribute("relay.duration_ms", durationMs);
        if (url.pathname !== "/api/health") {
          const logFn = response.status >= 500 ? logWarn : logInfo;
          logFn("api.route.completed", {
            requestId,
            route: url.pathname,
            method: request.method,
            status: response.status,
            durationMs,
          });
        }
        return response;
      } catch (error) {
        const appError = asAppError(error);
        const code = appError?.code ?? "INTERNAL_ERROR";
        const status = statusForAppErrorCode(code);
        span?.setAttribute("http.response.status_code", status);
        span?.setAttribute("error.type", code);
        if (shouldCaptureAppErrorCode(appError?.code)) {
          logError("api.route.error", error, {
            requestId,
            route: url.pathname,
            method: request.method,
            status,
            durationMs: Date.now() - startMs,
          });
          captureAsync(
            captureServerError(error, {
              source: "api_route",
              errorCode: code,
              method: request.method,
              path: url.pathname,
            }),
          );
        }
        const clientErr = toClientError(
          error instanceof Error ? error : new Error("INTERNAL_ERROR"),
        );
        return Response.json(
          { error: code, message: clientErr.message },
          { status, headers: { "Cache-Control": "no-store" } },
        );
      }
    },
  );
}

/**
 * Wraps Cloudflare Workflow execution so fatal errors emit structured JSON logs
 * and PostHog error telemetry before rethrowing (preventing silent `complete` runs).
 */
export async function withWorkflowErrorBoundary<T>(
  workflow: string,
  instanceId: string,
  fn: () => Promise<T>,
  meta: {
    readonly organizationId?: string;
    readonly projectId?: string;
    readonly shouldReport?: (error: unknown) => boolean;
  } = {},
): Promise<T> {
  const startMs = Date.now();
  return withSpan(
    "workflow.run",
    {
      "relay.workflow.name": workflow,
      "relay.workflow.instance_id": instanceId,
      "relay.organization_id": meta.organizationId,
      "relay.project_id": meta.projectId,
    },
    async () => {
      try {
        return await fn();
      } catch (error) {
        if (meta.shouldReport && !meta.shouldReport(error)) {
          throw error;
        }
        logError("workflow.run.error", error, {
          workflow,
          instanceId,
          organizationId: meta.organizationId,
          projectId: meta.projectId,
          durationMs: Date.now() - startMs,
        });
        await captureServerError(error, {
          source: "workflow",
          workflow,
          instanceId,
          organizationId: meta.organizationId,
          projectId: meta.projectId,
        });
        throw error;
      }
    },
  );
}
