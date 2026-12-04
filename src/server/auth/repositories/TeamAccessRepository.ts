import { and, eq, ne } from "drizzle-orm";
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

/** Set a member's role and the projects picked for them, fenced on expectedRole. */
async function setMemberAccess(
  organizationId: string,
  memberId: string,
  expectedRole: string,
  role: string,
  projectIds: string[],
): Promise<boolean> {
  // playbook-seam: fence role + member_projects update on organizationId and expectedRole
  // so concurrent approver or owner changes are never clobbered.
  const [updated] = await db
    .update(member)
    .set({ role })
    .where(
      and(
        eq(member.id, memberId),
        eq(member.organizationId, organizationId),
        eq(member.role, expectedRole),
        ne(member.role, "owner"),
      ),
    )
    .returning({ id: member.id });
  if (!updated) return false;
  await runBatch((tx) => [
    tx.delete(memberProjects).where(eq(memberProjects.memberId, memberId)),
    ...chunk(projectIds, PICKS_PER_INSERT).map((ids) =>
      tx
        .insert(memberProjects)
        .values(ids.map((projectId) => ({ memberId, projectId }))),
    ),
  ]);
  return true;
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
