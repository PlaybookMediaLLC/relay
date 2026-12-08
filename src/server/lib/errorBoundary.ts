import { createMiddleware } from "@tanstack/react-start";
import { waitUntil } from "cloudflare:workers";
import { shouldCaptureAppErrorCode } from "@/shared/error-codes";
import { asAppError, toClientError } from "@/server/lib/errors";
import { logError } from "@/server/lib/logger";
import { captureServerError } from "@/server/lib/posthog";

function statusForAppErrorCode(code: string | undefined): number {
  if (!code) return 500;
  switch (code) {
    case "VALIDATION_ERROR":
    case "INVALID_INPUT":
    case "BAD_REQUEST":
      return 400;
    case "UNAUTHENTICATED":
    case "UNAUTHORIZED":
      return 401;
    case "FORBIDDEN":
      return 403;
    case "NOT_FOUND":
      return 404;
    case "CONFLICT":
      return 409;
    case "RATE_LIMITED":
      return 429;
    case "UPSTREAM_UNAVAILABLE":
    case "SERVICE_UNAVAILABLE":
      return 503;
    default:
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
  try {
    return await handler();
  } catch (error) {
    const appError = asAppError(error);
    const code = appError?.code ?? "INTERNAL_ERROR";
    const status = statusForAppErrorCode(code);
    if (shouldCaptureAppErrorCode(appError?.code)) {
      logError("api.route.error", error, {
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
}

/**
 * Global TanStack Start request middleware covering all `/api/**` routes.
 * Server functions (`/_serverFn/`) remain handled by `errorHandlingMiddleware`.
 */
export const apiErrorBoundaryMiddleware = createMiddleware().server(
  async ({ next, request }) => {
    const pathname = new URL(request.url).pathname;
    if (!pathname.startsWith("/api/")) {
      return next();
    }
    return withApiErrorBoundary(request, async () => {
      const result = await next();
      return result.response;
    });
  },
);

/**
 * Wraps Cloudflare Workflow execution so fatal errors emit structured JSON logs
 * and PostHog error telemetry before rethrowing (preventing silent `complete` runs).
 */
export async function withWorkflowErrorBoundary<T>(
  workflow: string,
  instanceId: string,
  fn: () => Promise<T>,
  meta: { readonly organizationId?: string; readonly projectId?: string } = {},
): Promise<T> {
  const startMs = Date.now();
  try {
    return await fn();
  } catch (error) {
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
}
