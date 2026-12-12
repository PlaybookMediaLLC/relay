import { createFileRoute } from "@tanstack/react-router";

// Public full-text search for /docs. Fumadocs' search dialog calls this path.
export const Route = createFileRoute("/api/search")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        // playbook-seam: lazy-load docsSearch so MDX/fumadocs stay out of eager Worker startup
        const { docsSearch } = await import("@/server/lib/docsPage");
        const response = await docsSearch.GET(request);
        if (!response.ok) return response;
        const headers = new Headers(response.headers);
        headers.set("Cache-Control", "public, max-age=300, s-maxage=600");
        return new Response(response.body, {
          status: response.status,
          statusText: response.statusText,
          headers,
        });
      },
    },
  },
});
