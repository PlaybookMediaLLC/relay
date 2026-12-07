import { and, eq, exists, ne, sql } from "drizzle-orm";
import { chunk } from "remeda";
import { db } from "@/db";
import { runBatch } from "@/db/runBatch";
import {
  invitation,
  invitationProjects,
  member,
  memberProjects,
  projects,
} from "@/db/schema";

// D1 binds at most 100 parameters per statement, and each pick row takes two.
const PICKS_PER_INSERT = 50;

/** Every project id in the organization. Archived ones count: a pick survives
 *  archiving, and saving an edit keeps it. */
async function listOrganizationProjectIds(organizationId: string) {
  const rows = await db
    .select({ id: projects.id })
    .from(projects)
    .where(eq(projects.organizationId, organizationId));
  return rows.map((row) => row.id);
}

/** Set a member's role and the projects picked for them atomically, fenced on expectedRole. */
async function setMemberAccess(
  organizationId: string,
  memberId: string,
  expectedRole: string,
  role: string,
  projectIds: string[],
): Promise<boolean> {
  // playbook-seam: execute role + member_projects mutation inside one atomic
  // runBatch fenced on organizationId, expectedRole, and non-owner role so
  // partial failures or concurrent changes never leave role and picks out of sync.
  if (expectedRole === "owner" || role === "owner") return false;
  const before = await getMemberInOrganization(memberId, organizationId);
  if (!before || before.role !== expectedRole || before.role === "owner") {
    return false;
  }
  await runBatch((tx) => {
    const memberGuard = and(
      eq(member.id, memberId),
      eq(member.organizationId, organizationId),
      eq(member.role, role),
      ne(member.role, "owner"),
    );
    const guardExists = exists(
      tx.select({ id: member.id }).from(member).where(memberGuard),
    );
    return [
      tx
        .update(member)
        .set({ role })
        .where(
          and(
            eq(member.id, memberId),
            eq(member.organizationId, organizationId),
            eq(member.role, expectedRole),
            ne(member.role, "owner"),
          ),
        ),
      tx
        .delete(memberProjects)
        .where(and(eq(memberProjects.memberId, memberId), guardExists)),
      ...chunk(projectIds, PICKS_PER_INSERT).map((ids) =>
        tx.insert(memberProjects).select(
          tx
            .select({
              memberId: sql<string>`${memberId}`.as("member_id"),
              projectId: projects.id,
            })
            .from(projects)
            .where(
              and(
                eq(projects.organizationId, organizationId),
                sql`${projects.id} in (${sql.join(
                  ids.map((id) => sql`${id}`),
                  sql`, `,
                )})`,
                guardExists,
              ),
            ),
        ),
      ),
    ];
  });
  const after = await getMemberInOrganization(memberId, organizationId);
  return after?.role === role && after.role !== "owner";
}

/** Set a pending invitation's role and the projects it grants, together. */
async function setInvitationAccess(
  invitationId: string,
  role: string,
  projectIds: string[],
) {
  await runBatch((tx) => [
    tx.update(invitation).set({ role }).where(eq(invitation.id, invitationId)),
    tx
      .delete(invitationProjects)
      .where(eq(invitationProjects.invitationId, invitationId)),
    ...chunk(projectIds, PICKS_PER_INSERT).map((ids) =>
      tx
        .insert(invitationProjects)
        .values(ids.map((projectId) => ({ invitationId, projectId }))),
    ),
  ]);
}

/** Give a new member the projects their accepted invitation granted. */
async function grantInvitationProjects(invitationId: string, memberId: string) {
  const rows = await db
    .select({ projectId: invitationProjects.projectId })
    .from(invitationProjects)
    .where(eq(invitationProjects.invitationId, invitationId));
  await runBatch((tx) =>
    chunk(rows, PICKS_PER_INSERT).map((picks) =>
      tx
        .insert(memberProjects)
        .values(picks.map(({ projectId }) => ({ memberId, projectId })))
        .onConflictDoNothing(),
    ),
  );
}

/** Every member's and invitation's picked projects in the org, by their id. */
async function listOrganizationPicks(organizationId: string) {
  const [memberPicks, invitationPicks] = await Promise.all([
    db
      .select({
        id: memberProjects.memberId,
        projectId: memberProjects.projectId,
      })
      .from(memberProjects)
      .innerJoin(member, eq(member.id, memberProjects.memberId))
      .where(eq(member.organizationId, organizationId)),
    db
      .select({
        id: invitationProjects.invitationId,
        projectId: invitationProjects.projectId,
      })
      .from(invitationProjects)
      .innerJoin(invitation, eq(invitation.id, invitationProjects.invitationId))
      .where(eq(invitation.organizationId, organizationId)),
  ]);
  return { memberPicks, invitationPicks };
}

async function getMemberInOrganization(
  memberId: string,
  organizationId: string,
) {
  const [row] = await db
    .select({ userId: member.userId, role: member.role })
    .from(member)
    .where(
      and(eq(member.id, memberId), eq(member.organizationId, organizationId)),
    )
    .limit(1);
  return row ?? null;
}

export const TeamAccessRepository = {
  listOrganizationProjectIds,
  setMemberAccess,
  setInvitationAccess,
  grantInvitationProjects,
  listOrganizationPicks,
  getMemberInOrganization,
} as const;
