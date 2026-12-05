import { createFileRoute } from "@tanstack/react-router";
import {
  jsonNoStore,
  notFound,
  readSignedBody,
} from "@/server/features/growth/internalAuth";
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
        const data = parsed.data;
        const context = {
          organizationId: data.organizationId,
          userId: data.userId,
          userEmail: data.userEmail,
          role: data.role,
        };
        switch (data.kind) {
          case "run_performance_lab": {
            if (!data.opportunityId) {
              return jsonNoStore({ error: "Missing opportunityId." }, 422);
            }
            const { PerformanceLabService } =
              await import("@/server/features/performance/PerformanceLabService");
            const result = await PerformanceLabService.run(context, {
              projectId: data.projectId,
              opportunityId: data.opportunityId,
            });
            return jsonNoStore(result);
          }
          case "detect_opportunities": {
            const { OpportunityService } =
              await import("@/server/features/opportunities/services/OpportunityService");
            const result = await OpportunityService.detect(
              context,
              data.projectId,
            );
            return jsonNoStore(result);
          }
          case "index_docs": {
            const { DocsSettingsService } =
              await import("@/server/features/docs/DocsSettingsService");
            const result = await DocsSettingsService.indexNow(
              context,
              data.projectId,
            );
            return jsonNoStore(result);
          }
          case "process_support": {
            const { SupportSourceService } =
              await import("@/server/features/support/SupportSourceService");
            const result = await SupportSourceService.processNow(
              context,
              data.projectId,
            );
            return jsonNoStore(result);
          }
          case "find_content_gaps": {
            const { ContentGapService } =
              await import("@/server/features/opportunities/services/ContentGapService");
            const result = await ContentGapService.detect(context, {
              projectId: data.projectId,
              domains: data.domains ?? [],
              confirmedCredits: data.confirmedCredits ?? 0,
            });
            return jsonNoStore(result);
          }
        }
      },
    },
  },
});
