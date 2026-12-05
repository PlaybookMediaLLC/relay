import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { PromptTrackingPage } from "@/client/features/ai-visibility/PromptTrackingPage";
import { PROMPT_TRACKING_TABS } from "@/client/features/ai-visibility/PromptTrackingTabs";
import {
  aiRunResultsQueryOptions,
  aiTrackerQueryOptions,
  aiTrendQueryOptions,
  DEFAULT_AI_TREND_DAYS,
} from "@/client/features/ai-visibility/shared";
import { queryClient } from "@/client/tanstack-db/queryClient";

const tabs = PROMPT_TRACKING_TABS.map((item) => item.value);

export const Route = createFileRoute("/_app/p/$projectId/ai-visibility/")({
  validateSearch: z.object({
    tab: z.enum(tabs).optional().catch(undefined),
  }),
  loader: ({ params: { projectId } }) => {
    void queryClient.prefetchQuery(
      aiTrendQueryOptions(projectId, DEFAULT_AI_TREND_DAYS),
    );
    // playbook-seam: let QueryClient's staleTime cache hover preloads instead of forcing staleTime: 0
    void queryClient
      .fetchQuery(aiTrackerQueryOptions(projectId))
      .then((state) => {
        const runId = state.recentRuns[0]?.id;
        if (runId)
          return queryClient.prefetchQuery(
            aiRunResultsQueryOptions(projectId, runId),
          );
      })
      .catch(() => undefined);
  },
  component: PromptTrackingRoute,
});

function PromptTrackingRoute() {
  const { projectId } = Route.useParams();
  const { tab } = Route.useSearch();
  return (
    <PromptTrackingPage
      key={projectId}
      projectId={projectId}
      tab={tab ?? "prompts"}
    />
  );
}
