import { createMiddleware } from "@tanstack/react-start";

/**
 * Global request middleware catching unhandled exceptions on `/api/**` routes.
 * Dynamically imports `@/server/lib/errorBoundary` inside `.server(...)` so
 * `cloudflare:workers` never enters the client bundle.
 */
export const apiErrorBoundaryMiddleware = createMiddleware({
  type: "request",
}).server(async ({ request, next }) => {
  const pathname = new URL(request.url).pathname;
  if (!pathname.startsWith("/api/")) {
    return next();
  }
  const { withApiErrorBoundary } = await import("@/server/lib/errorBoundary");
  return withApiErrorBoundary(request, async () => {
    const result = await next();
    return result.response;
  });
});
