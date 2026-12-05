import { createFileRoute } from "@tanstack/react-router";
import { env } from "cloudflare:workers";
import { z } from "zod";
import { verifyDataforseoPingback } from "@/server/lib/dataforseo/pingback";

const querySchema = z.object({
  kind: z.enum(["rank-check", "ai-visibility"]),
  id: z.string().min(1).max(128),
  sig: z.string().min(64).max(64),
  task: z.string().max(128).optional(),
});

async function handlePingback(request: Request): Promise<Response> {
  const url = new URL(request.url);
  const parsed = querySchema.safeParse({
    kind: url.searchParams.get("kind"),
    id: url.searchParams.get("id"),
    sig: url.searchParams.get("sig"),
    task: url.searchParams.get("task") ?? undefined,
  });
  if (!parsed.success) {
    return new Response("Not found", { status: 404 });
  }
  const { kind, id, sig, task } = parsed.data;
  if (!(await verifyDataforseoPingback(kind, id, sig))) {
    return new Response("Not found", { status: 404 });
  }
  try {
    const workflow =
      kind === "rank-check"
        ? env.RANK_CHECK_WORKFLOW
        : env.AI_VISIBILITY_WORKFLOW;
    const instance = await workflow.get(id);
    await instance.sendEvent({
      type: "dataforseo-ready",
      payload: { taskId: task ?? null },
    });
  } catch {
    // Workflow may already have moved past waitForEvent or completed.
  }
  return Response.json(
    { ok: true },
    { headers: { "cache-control": "no-store" } },
  );
}

export const Route = createFileRoute("/api/webhooks/dataforseo")({
  server: {
    handlers: {
      GET: ({ request }: { request: Request }) => handlePingback(request),
      POST: ({ request }: { request: Request }) => handlePingback(request),
    },
  },
});
