import { hasOrgPermission } from "@/lib/org-permissions";
import type { EnsuredUserContext } from "@/middleware/ensure-user/types";
import { organizationSpend } from "@/server/billing/spendQueries";
import { DashboardSiteService } from "@/server/features/dashboard/services/DashboardSiteService";
import { ExperimentRepository } from "@/server/features/experiments/repositories/ExperimentRepository";
import { listProjects } from "@/server/features/projects/services/projects";
import type {
  OrganizationSummary,
  Portfolio,
  PortfolioProject,
} from "@/types/schemas/portfolio";
import { PortfolioRepository } from "../repositories/PortfolioRepository";

type PortfolioContext = Pick<
  EnsuredUserContext,
  "organizationId" | "userId" | "role"
>;

const NO_EXPERIMENTS = {
  encouraging: 0,
  inconclusive: 0,
  negative: 0,
  measuring: 0,
};

// RFC-0007 6.2: Search Console totals from the dashboard's stored 28-day
// summary only. A project whose dashboard has not loaded them shows that, and
// the page never calls Google.
function toSearchSummary(
  entry:
    | { connected: false; cached: null }
    | {
        connected: true;
        cached: {
          fetchedAt: string;
          value: {
            connected: boolean;
            clicks: number;
            impressions: number;
            startDate: string;
            endDate: string;
          };
        } | null;
      }
    | undefined,
): PortfolioProject["search"] {
  if (!entry?.connected) return { status: "not_connected" };
  if (!entry.cached?.value.connected) return { status: "not_loaded" };
  const { clicks, impressions, startDate, endDate } = entry.cached.value;
  return {
    status: "loaded",
    clicks,
    impressions,
    startDate,
    endDate,
    fetchedAt: entry.cached.fetchedAt,
    sameDates: true,
  };
}

/** RFC-0007 6.1: one row per active project, from what each project has. */
async function organizationSummary(
  access: PortfolioContext,
): Promise<OrganizationSummary> {
  const { organizationId } = access;
  const canViewAllProjects = hasOrgPermission(access.role, {
    project: ["accessAll"],
  });
  const [projects, opportunityRows, experiments] = await Promise.all([
    listProjects(access),
    PortfolioRepository.openOpportunityCounts(organizationId),
    ExperimentRepository.labelCountsForOrganization(organizationId),
  ]);
  const [spend, searchTotalsByProject] = await Promise.all([
    organizationSpend(
      organizationId,
      canViewAllProjects ? projects : undefined,
    ),
    DashboardSiteService.getCachedKeywordTotals(
      projects.map((project) => project.id),
      organizationId,
    ),
  ]);
  const searches = projects.map((project) =>
    toSearchSummary(searchTotalsByProject.get(project.id)),
  );
  // Compare like with like: the newest stored window is the reference.
  const newest = searches.reduce(
    (latest, search) =>
      search.status === "loaded" && search.endDate > latest
        ? search.endDate
        : latest,
    "",
  );
  const projectSummaries = projects.map((project, index) => {
    const rows = opportunityRows.filter((row) => row.projectId === project.id);
    const byStatus: PortfolioProject["opportunitiesByStatus"] = {};
    const byType: PortfolioProject["opportunitiesByType"] = {};
    for (const row of rows) {
      byStatus[row.status] = (byStatus[row.status] ?? 0) + row.total;
      byType[row.type] = (byType[row.type] ?? 0) + row.total;
    }
    const spent = spend.projects.find((row) => row.id === project.id);
    const search = searches[index] ?? { status: "not_loaded" };
    return {
      id: project.id,
      name: project.name,
      domain: project.domain,
      openOpportunities: rows.reduce((sum, row) => sum + row.total, 0),
      opportunitiesByStatus: byStatus,
      opportunitiesByType: byType,
      experiments: experiments.get(project.id) ?? NO_EXPERIMENTS,
      spend: {
        committed: spent?.committed ?? 0,
        limit: spent?.limit ?? null,
      },
      search:
        search.status === "loaded"
          ? { ...search, sameDates: search.endDate === newest }
          : search,
    };
  });
  return {
    organizationId,
    periodMonth: spend.periodMonth,
    // A picked-projects member sees only their visible projects' spend, never
    // org-wide totals or limits that include hidden projects.
    committed: canViewAllProjects
      ? spend.committed
      : projectSummaries.reduce((sum, row) => sum + row.spend.committed, 0),
    limit: canViewAllProjects ? spend.limit : null,
    projects: projectSummaries,
  };
}

/**
 * The caller's organization, and each client organization whose owner
 * accepted it as their agency (RFC-0007 6.6). Read-only for every member.
 */
async function summary(context: PortfolioContext): Promise<Portfolio> {
  const canViewAllProjects = hasOrgPermission(context.role, {
    project: ["accessAll"],
  });
  const [own, clients] = await Promise.all([
    organizationSummary(context),
    canViewAllProjects
      ? PortfolioRepository.activeClients(context.organizationId)
      : Promise.resolve([]),
  ]);
  return {
    ...own,
    clients: await Promise.all(
      clients.map(async (client) => ({
        ...(await organizationSummary({
          organizationId: client.organizationId,
          userId: context.userId,
          role: "admin",
        })),
        linkId: client.linkId,
        organizationName: client.organizationName,
      })),
    ),
  };
}

export const PortfolioService = { summary };
