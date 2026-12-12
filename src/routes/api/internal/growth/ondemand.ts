import { createFileRoute } from "@tanstack/react-router";
import {
  jsonNoStore,
  notFound,
  readSignedBody,
} from "@/server/features/growth/internalAuth";
import { AuthRepository } from "@/server/auth/repositories/AuthRepository";
import { usesBetterAuthServer } from "@/server/lib/runtime-env";
import { ondemandJobInputSchema } from "@/types/schemas/growthJobs";

export const Route = createFileRoute("/api/internal/growth/ondemand")({
  server: {
    handlers: {
      POST: async ({ request }: { request: Request }) => {
        const body = await readSignedBody(request);
        if (body === null) return notFound();
        const parsed = ondemandJobInputSchema.safeParse(body);
        if (!parsed.success) {
          return jsonNoStore({ error: "Invalid body." }, 422);
        }
        const { organizationId, userId, projectId, role } = parsed.data;
        // A signed request proves who queued the job, not current membership.
        const membership = (await usesBetterAuthServer())
          ? await AuthRepository.getMembership(userId, organizationId)
          : { role };
        if (!membership) return notFound();
        const { DocsSettingsService } =
          await import("@/server/features/docs/DocsSettingsService");
        const result = await DocsSettingsService.indexNow(
          { organizationId, userId, role: membership.role },
          projectId,
        );
        return jsonNoStore(result);
      },
    },
  },
});
