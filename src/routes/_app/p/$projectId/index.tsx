import { dashboardSearchSchema } from "@/types/schemas/dashboard";
import { createFileRoute } from "@tanstack/react-router";
import { DashboardPage } from "@/client/features/dashboard/DashboardPage";
import { googleConnectionOptions } from "@/client/features/integrations/googleProviders";
import { pageHead } from "@/client/lib/pageHead";
import { queryClient } from "@/client/tanstack-db/queryClient";
import {
  getDashboardActivation,
  getDashboardOverview,
} from "@/serverFunctions/dashboard";

export const Route = createFileRoute("/_app/p/$projectId/")({
  head: () => pageHead("Dashboard"),
  validateSearch: dashboardSearchSchema,
  loader: ({ params }) => {
    // Without Search Console, the dashboard opens on its connect card, which
    // needs this check: start it with the page's data, not after it.
    void queryClient.prefetchQuery(
      googleConnectionOptions("gsc", params.projectId),
    );
    // playbook-seam: warm activation + overview on link hover so Dashboard paints in 0 extra RTTs
    void queryClient.prefetchQuery({
      queryKey: ["dashboardActivation", params.projectId],
      queryFn: () =>
        getDashboardActivation({ data: { projectId: params.projectId } }),
    });
    void queryClient.prefetchQuery({
      queryKey: ["dashboardOverview", params.projectId],
      queryFn: () =>
        getDashboardOverview({ data: { projectId: params.projectId } }),
    });
  },
  component: DashboardRoute,
});

function DashboardRoute() {
  const { projectId } = Route.useParams();
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  return (
    <DashboardPage
      key={projectId}
      projectId={projectId}
      tab={search.tab}
      onTabChange={(tab) => void navigate({ search: { tab } })}
    />
  );
}
