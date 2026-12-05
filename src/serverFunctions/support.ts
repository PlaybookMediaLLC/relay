import { createServerFn } from "@tanstack/react-start";
import { SupportSourceService } from "@/server/features/support/SupportSourceService";
import { triggerRealtimeTask } from "@/server/features/growth/triggerClient";
import { authorizePublishing } from "@/server/features/publishing/publishingAccess";
import { requireProjectContext } from "@/serverFunctions/middleware";
import { docsProjectSchema } from "@/types/schemas/docs";

// RFC-0017 5.4: GitHub Issues as a read-only support source.
export const getSupportSource = createServerFn({ method: "POST" })
  .middleware(requireProjectContext)
  .validator(docsProjectSchema)
  .handler(({ context }) =>
    SupportSourceService.status(context, context.projectId),
  );

export const connectSupportSource = createServerFn({ method: "POST" })
  .middleware(requireProjectContext)
  .validator(docsProjectSchema)
  .handler(({ context }) =>
    SupportSourceService.connect(context, context.projectId),
  );

export const disconnectSupportSource = createServerFn({ method: "POST" })
  .middleware(requireProjectContext)
  .validator(docsProjectSchema)
  .handler(({ context }) =>
    SupportSourceService.disconnect(context, context.projectId),
  );

export const processSupportNow = createServerFn({ method: "POST" })
  .middleware(requireProjectContext)
  .validator(docsProjectSchema)
  .handler(async ({ context }) => {
    await authorizePublishing(context, context.projectId, true);
    const triggerRun = await triggerRealtimeTask(
      "ondemand-project-job",
      {
        kind: "process_support",
        projectId: context.projectId,
        organizationId: context.organizationId,
        userId: context.userId,
        userEmail: context.userEmail,
        role: context.role,
      },
      {
        concurrencyKey: context.projectId,
        tags: [`project:${context.projectId}`, "ondemand:support"],
      },
    );
    if (triggerRun) {
      return { queued: true as const, triggerRun };
    }
    const result = await SupportSourceService.processNow(
      context,
      context.projectId,
    );
    return { queued: false as const, result, triggerRun: null };
  });
