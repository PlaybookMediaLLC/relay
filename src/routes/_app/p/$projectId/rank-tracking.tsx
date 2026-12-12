import { createFileRoute, Outlet, useParams } from "@tanstack/react-router";
import { BackLink, PageHeader } from "@/client/components/PageHeader";
import { pageHead } from "@/client/lib/pageHead";
import { currencyQueryOptions } from "@/client/features/settings/currencyQueries";
import { queryClient } from "@/client/tanstack-db/queryClient";

export const Route = createFileRoute("/_app/p/$projectId/rank-tracking")({
  head: () => pageHead("Rank Tracking"),
  // CPC shows in the user's currency (see useMoney).
  loader: () => queryClient.ensureQueryData(currencyQueryOptions()),
  component: RankTrackingLayout,
});

function RankTrackingLayout() {
  // Only the domain detail route has a config id, and only it links back.
  const { projectId, configId } = useParams({ strict: false });

  return (
    <div className="page-pad overflow-auto">
      <div className="mx-auto max-w-7xl space-y-4">
        <PageHeader
          title="Rank Tracking"
          description="Track keyword positions across domains"
          backLink={
            projectId && configId ? (
              <BackLink to="/p/$projectId/rank-tracking" params={{ projectId }}>
                Tracked domains
              </BackLink>
            ) : undefined
          }
        />

        <Outlet />
      </div>
    </div>
  );
}
