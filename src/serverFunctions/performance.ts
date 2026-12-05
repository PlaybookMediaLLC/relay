import { createServerFn } from "@tanstack/react-start";
import { PerformanceFixService } from "@/server/features/performance/PerformanceFixService";
import { PerformanceLabService } from "@/server/features/performance/PerformanceLabService";
import { PerformanceVitalsService } from "@/server/features/performance/PerformanceVitalsService";
import { PerformanceResultService } from "@/server/features/performance/PerformanceResultService";
import { authorizePublishing } from "@/server/features/publishing/publishingAccess";
import { triggerRealtimeTask } from "@/server/features/growth/triggerClient";
import { requireProjectContext } from "@/serverFunctions/middleware";
import { accessibilityProjectInputSchema } from "@/types/schemas/accessibility";
import { performanceFixInputSchema } from "@/types/schemas/performance";
import { opportunityDraftInputSchema } from "@/types/schemas/proposalDrafts";

// RFC-0014 5.6: the field result of a performance item.
export const getPerformanceResult = createServerFn({ method: "POST" })
  .middleware(requireProjectContext)
  .validator(opportunityDraftInputSchema)
  .handler(({ context, data }) =>
    PerformanceResultService.get(context, {
      ...data,
      projectId: context.projectId,
    }),
  );

export const refreshPerformanceResult = createServerFn({ method: "POST" })
  .middleware(requireProjectContext)
  .validator(opportunityDraftInputSchema)
  .handler(({ context, data }) =>
    PerformanceResultService.refresh(context, {
      ...data,
      projectId: context.projectId,
    }),
  );

// RFC-0014 5.5: prepare a performance fix in code for review.
export const preparePerformanceFix = createServerFn({ method: "POST" })
  .middleware(requireProjectContext)
  .validator(performanceFixInputSchema)
  .handler(({ context, data }) =>
    PerformanceFixService.prepare(context, {
      ...data,
      projectId: context.projectId,
    }),
  );

// RFC-0014 5.6: lab checks of three Lighthouse runs.
export const getPerformanceLab = createServerFn({ method: "POST" })
  .middleware(requireProjectContext)
  .validator(opportunityDraftInputSchema)
  .handler(({ context, data }) =>
    PerformanceLabService.state(context, {
      ...data,
      projectId: context.projectId,
    }),
  );

export const runPerformanceLab = createServerFn({ method: "POST" })
  .middleware(requireProjectContext)
  .validator(opportunityDraftInputSchema)
  .handler(async ({ context, data }) => {
    await authorizePublishing(context, context.projectId, true);
    const triggerRun = await triggerRealtimeTask(
      "ondemand-project-job",
      {
        kind: "run_performance_lab",
        projectId: context.projectId,
        organizationId: context.organizationId,
        userId: context.userId,
        userEmail: context.userEmail,
        role: context.role,
        opportunityId: data.opportunityId,
      },
      {
        concurrencyKey: context.projectId,
        tags: [`project:${context.projectId}`, "ondemand:lab"],
      },
    );
    if (triggerRun) {
      return {
        ok: true,
        message:
          "Lab check started in background. Results will appear shortly.",
        triggerRun,
      };
    }
    const result = await PerformanceLabService.run(context, {
      ...data,
      projectId: context.projectId,
    });
    return { ...result, triggerRun: null };
  });

// RFC-0014 5.7: the snippet's events from the site's own GA4.
export const getWebVitalsReport = createServerFn({ method: "POST" })
  .middleware(requireProjectContext)
  .validator(accessibilityProjectInputSchema)
  .handler(({ context }) =>
    PerformanceVitalsService.report(context, context.projectId),
  );
