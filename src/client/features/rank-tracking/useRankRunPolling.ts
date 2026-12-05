import { useEffect, useRef } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { getLatestRankRun } from "@/serverFunctions/rank-tracking";

/**
 * Polls the latest rank check run for a config while active, auto-refreshing
 * results and history in an effect when it observes a completed or failed run.
 */
export function useRankRunPolling(projectId: string, configId: string) {
  const queryClient = useQueryClient();
  const lastTerminalRunRef = useRef<string | undefined>(undefined);

  const { data: latestRun } = useQuery({
    queryKey: ["rankTrackingLatestRun", projectId, configId],
    queryFn: () => getLatestRankRun({ data: { projectId, configId } }),
    refetchInterval: (query) => {
      const run = query.state.data;
      // playbook-seam: poll actively only while a run is pending/running; stop idle 30s polling
      if (run?.status === "pending" || run?.status === "running") {
        if (run.maybeStale || run.isDelayed) return 30_000;
        return 3000;
      }
      return false;
    },
  });

  // playbook-seam: trigger cache invalidation in useEffect instead of inside refetchInterval
  useEffect(() => {
    const isTerminal =
      latestRun?.status === "completed" || latestRun?.status === "failed";
    if (!isTerminal) return;
    const terminalRunKey = `${projectId}:${configId}:${latestRun.id}:${latestRun.status}`;
    if (lastTerminalRunRef.current === terminalRunKey) return;
    lastTerminalRunRef.current = terminalRunKey;
    void queryClient.invalidateQueries({
      queryKey: ["rankTrackingResults", projectId, configId],
    });
    void queryClient.invalidateQueries({
      queryKey: ["rankConfigTrend", projectId, configId],
    });
    void queryClient.invalidateQueries({
      queryKey: ["rankPositionMatrix", projectId, configId],
    });
    void queryClient.invalidateQueries({
      queryKey: ["rankKeywordHistory", projectId, configId],
    });
  }, [latestRun?.id, latestRun?.status, projectId, configId, queryClient]);

  return latestRun;
}
