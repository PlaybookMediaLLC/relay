import { createFileRoute } from "@tanstack/react-router";
import {
  jsonNoStore,
  notFound,
  readSignedBody,
} from "@/server/features/growth/internalAuth";
import { githubAppWebhookInternalSchema } from "@/types/schemas/growthJobs";

export const Route = createFileRoute("/api/internal/webhooks/github-app")({
  server: {
    handlers: {
      POST: async ({ request }: { request: Request }) => {
        const body = await readSignedBody(request);
        if (body === null) return notFound();
        const parsed = githubAppWebhookInternalSchema.safeParse(body);
        if (!parsed.success) {
          return jsonNoStore({ error: "Invalid body." }, 422);
        }
        const { handleDeploymentStatus, releaseDelivery } =
          await import("@/server/features/seo-checks/githubAppMode");
        try {
          const result = await handleDeploymentStatus(parsed.data.payload);
          return jsonNoStore({ result });
        } catch (error) {
          await releaseDelivery(parsed.data.delivery);
          throw error;
        }
      },
    },
  },
});
