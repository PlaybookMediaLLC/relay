import { createFileRoute } from "@tanstack/react-router";
import { ThisWeekPage, thisWeekKey } from "@/client/features/work/ThisWeekPage";
import { queryClient } from "@/client/tanstack-db/queryClient";
import { getThisWeek } from "@/serverFunctions/work";

// RFC-0018 5.9: the project's weekly work view.
export const Route = createFileRoute("/_app/p/$projectId/work")({
  loader: ({ params: { projectId } }) => {
    void queryClient.prefetchQuery({
      queryKey: thisWeekKey(projectId),
      queryFn: () => getThisWeek({ data: { projectId } }),
    });
  },
  component: ThisWeekRoute,
});

function ThisWeekRoute() {
  const { projectId } = Route.useParams();
  return <ThisWeekPage key={projectId} projectId={projectId} />;
}
