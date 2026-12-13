import { createFileRoute } from "@tanstack/react-router";
import { buildAlbusBootstrapPayload } from "@/server/lib/albusWidget";

// Public + authenticated Albus widget bootstrap endpoint. Uses a TanStack API
// route rather than a server function so public/marketing pages can boot the
// anonymous widget while signed-in sessions receive a short-lived HS256 JWT.
export const Route = createFileRoute("/api/albus-widget")({
  server: {
    handlers: {
      GET: async ({ request }) =>
        Response.json(await buildAlbusBootstrapPayload(request), {
          headers: { "cache-control": "private, no-store" },
        }),
    },
  },
});
