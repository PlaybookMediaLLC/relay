import { and, eq, isNull, sql, type SQL } from "drizzle-orm";
import { db } from "@/db";
import { projects, spendLedger, spendLimits } from "@/db/schema";

// RFC-0009 5.2: committed spend for a month is the real cost once known,
// plus the estimate of rows that are still admitted.
export const periodOf = (now: Date) => now.toISOString().slice(0, 7);

export const committedCredits = sql<number>`coalesce(sum(case when ${spendLedger.status} = 'admitted' then ${spendLedger.estimatedCredits} when ${spendLedger.status} in ('settled', 'settle_failed') then coalesce(${spendLedger.actualCredits}, 0) else 0 end), 0)`;

export function committedIn(scope: SQL, periodMonth: string) {
  return sql<number>`(select ${committedCredits} from ${spendLedger} where ${scope} and ${spendLedger.periodMonth} = ${periodMonth})`;
}

export type LimitUse = {
  scope: "project" | "organization";
  limit: number;
  committed: number;
};

/** The project's and the organization's limits with this month's spend. */
export async function limitUse(
  organizationId: string,
  projectId: string | null,
  periodMonth: string,
): Promise<LimitUse[]> {
  const limits = (
    await db
      .select()
      .from(spendLimits)
      .where(eq(spendLimits.organizationId, organizationId))
  ).filter((row) => row.projectId === null || row.projectId === projectId);
  if (!limits.length) return [];
  const rowCredits = sql<number>`case when ${spendLedger.status} = 'admitted' then ${spendLedger.estimatedCredits} when ${spendLedger.status} in ('settled', 'settle_failed') then coalesce(${spendLedger.actualCredits}, 0) else 0 end`;
  const [totals] = await db
    .select({
      organization: sql<number>`coalesce(sum(${rowCredits}), 0)`,
      project: projectId
        ? sql<number>`coalesce(sum(case when ${spendLedger.projectId} = ${projectId} then ${rowCredits} else 0 end), 0)`
        : sql<number>`0`,
    })
    .from(spendLedger)
    .where(
      and(
        eq(spendLedger.organizationId, organizationId),
        eq(spendLedger.periodMonth, periodMonth),
      ),
    );
  return limits.map((row) => ({
    scope: row.projectId ? "project" : "organization",
    limit: row.monthlyLimitCredits,
    committed: Number(
      row.projectId ? (totals?.project ?? 0) : (totals?.organization ?? 0),
    ),
  }));
}

/**
 * This month's committed spend and the limits of an organization and each of
 * its active projects (RFC-0009 5.5). Shared by the spending card and the
 * portfolio summary (RFC-0007 6.1); callers authorize the organization.
 */
export async function organizationSpend(
  organizationId: string,
  existingProjects?: readonly { id: string; name: string }[],
): Promise<{
  periodMonth: string;
  limit: number | null;
  committed: number;
  projects: {
    id: string;
    name: string;
    committed: number;
    limit: number | null;
  }[];
  features: { feature: string | null; committed: number }[];
}> {
  const periodMonth = periodOf(new Date());
  const inPeriod = and(
    eq(spendLedger.organizationId, organizationId),
    eq(spendLedger.periodMonth, periodMonth),
  );
  const [limits, projectRows, breakdown] = await Promise.all([
    db
      .select()
      .from(spendLimits)
      .where(eq(spendLimits.organizationId, organizationId)),
    existingProjects
      ? Promise.resolve(existingProjects)
      : db
          .select({ id: projects.id, name: projects.name })
          .from(projects)
          .where(
            and(
              eq(projects.organizationId, organizationId),
              isNull(projects.archivedAt),
            ),
          ),
    db
      .select({
        projectId: spendLedger.projectId,
        feature: spendLedger.feature,
        credits: committedCredits,
      })
      .from(spendLedger)
      .where(inPeriod)
      .groupBy(spendLedger.projectId, spendLedger.feature),
  ]);
  const byProject = new Map<string | null, number>();
  const byFeature = new Map<string | null, number>();
  let committed = 0;
  for (const row of breakdown) {
    const credits = Number(row.credits);
    committed += credits;
    byProject.set(row.projectId, (byProject.get(row.projectId) ?? 0) + credits);
    byFeature.set(row.feature, (byFeature.get(row.feature) ?? 0) + credits);
  }
  const limitByProject = new Map(
    limits.map((row) => [row.projectId, row.monthlyLimitCredits]),
  );
  return {
    periodMonth,
    limit: limitByProject.get(null) ?? null,
    committed,
    projects: projectRows.map((row) => ({
      id: row.id,
      name: row.name,
      committed: byProject.get(row.id) ?? 0,
      limit: limitByProject.get(row.id) ?? null,
    })),
    features: [...byFeature.entries()]
      .map(([feature, credits]) => ({ feature, committed: credits }))
      .filter((row) => row.committed > 0),
  };
}
