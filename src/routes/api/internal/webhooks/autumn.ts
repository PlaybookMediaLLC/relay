import { createFileRoute } from "@tanstack/react-router";
import {
  jsonNoStore,
  notFound,
  readSignedBody,
} from "@/server/features/growth/internalAuth";
import { autumnWebhookInternalSchema } from "@/types/schemas/growthJobs";

export const Route = createFileRoute("/api/internal/webhooks/autumn")({
  server: {
    handlers: {
      POST: async ({ request }: { request: Request }) => {
        const body = await readSignedBody(request);
        if (body === null) return notFound();
        const parsed = autumnWebhookInternalSchema.safeParse(body);
        if (!parsed.success) {
          return jsonNoStore({ error: "Invalid body." }, 422);
        }
        const [{ syncAutumnCustomerStatus }, { trackDubSalesForOrganization }] =
          await Promise.all([
            import("@/server/billing/customer-status-sync"),
            import("@/server/referrals/dub"),
          ]);
        await syncAutumnCustomerStatus(parsed.data.customerId);
        await trackDubSalesForOrganization(parsed.data.customerId);
        return jsonNoStore({ ok: true });
      },
    },
  },
});
