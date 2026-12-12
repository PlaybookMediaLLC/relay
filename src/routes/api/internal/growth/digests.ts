import { createFileRoute } from "@tanstack/react-router";
import {
  jsonNoStore,
  notFound,
  readSignedBody,
} from "@/server/features/growth/internalAuth";
import { growthDigestInputSchema } from "@/types/schemas/growthJobs";

// RFC-0008 5.11: paginated email digest runner for Trigger.dev mode.
export const Route = createFileRoute("/api/internal/growth/digests")({
  server: {
    handlers: {
      POST: async ({ request }: { request: Request }) => {
        const body = await readSignedBody(request);
        if (body === null) return notFound();
        const input = growthDigestInputSchema.safeParse(body);
        if (!input.success) return jsonNoStore({ error: "Invalid body." }, 422);
        const { sendDigests } =
          await import("@/server/features/growth/emailDigest");
        const result = await sendDigests(new Date(), {
          afterId: input.data.afterId,
          maxBatches: 1,
        });
        return jsonNoStore(result);
      },
    },
  },
});
