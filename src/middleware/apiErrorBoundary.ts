import { createMiddleware } from "@tanstack/react-start";

/**
 * Global request middleware catching unhandled exceptions on `/api/**` routes
 * and emitting OTEL spans across all TanStack Start server requests.
 * Dynamically imports server modules inside `.server(...)` so
 * `cloudflare:workers` never enters the client bundle.
 */
export const apiErrorBoundaryMiddleware = createMiddleware({
  type: "request",
}).server(async ({ request, next }) => {
  const pathname = new URL(request.url).pathname;
  if (pathname.startsWith("/api/")) {
    const { withApiErrorBoundary } = await import("@/server/lib/errorBoundary");
    return withApiErrorBoundary(request, async () => {
      const result = await next();
      return result.response;
    });
  }
  const { withSpan } = await import("@/server/lib/tracing");
  return withSpan(
    "http.request",
    {
      "http.request.method": request.method,
      "url.path": pathname,
      "cloudflare.ray_id": request.headers.get("cf-ray") ?? undefined,
    },
    async (span) => {
      const result = await next();
      span?.setAttribute("http.response.status_code", result.response.status);
      return result;
    },
  );
});
