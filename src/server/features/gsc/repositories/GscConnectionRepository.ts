import { and, eq, inArray, sql } from "drizzle-orm";
import { chunk } from "remeda";
import { db } from "@/db";
import { gscConnections } from "@/db/schema";
import { connectorIsMember } from "@/server/features/google/connectorIsMember";

export type GscConnection = typeof gscConnections.$inferSelect;

/** The project's connection, while the member who made it is still in the
 *  organization (see connectorIsMember). */
async function getByProjectId(
  projectId: string,
): Promise<GscConnection | null> {
  const rows = await db
    .select()
    .from(gscConnections)
    .where(
      and(
        eq(gscConnections.projectId, projectId),
        await connectorIsMember(gscConnections),
      ),
    )
    .limit(1);
  return rows[0] ?? null;
}

// playbook-seam: batch lookup for portfolio summary without per-project N+1.
async function listByProjectIds(
  projectIds: readonly string[],
): Promise<Map<string, GscConnection>> {
  const uniqueIds = [...new Set(projectIds)];
  if (!uniqueIds.length) return new Map();
  const membershipCondition = await connectorIsMember(gscConnections);
  const rows: GscConnection[] = [];
  for (const ids of chunk(uniqueIds, 90)) {
    const batch = await db
      .select()
      .from(gscConnections)
      .where(and(inArray(gscConnections.projectId, ids), membershipCondition));
    rows.push(...batch);
  }
  return new Map(rows.map((row) => [row.projectId, row]));
}

async function upsert(input: {
  projectId: string;
  organizationId: string;
  siteUrl: string;
  platform?: string | null;
  platformHandle?: string | null;
  connectedByUserId: string;
  gscAccountId: string;
  connectedAccountEmail: string | null;
}): Promise<GscConnection> {
  const platform = input.platform ?? null;
  const platformHandle = input.platformHandle ?? null;
  const [row] = await db
    .insert(gscConnections)
    .values({ id: crypto.randomUUID(), ...input, platform, platformHandle })
    .onConflictDoUpdate({
      target: gscConnections.projectId,
      set: {
        siteUrl: input.siteUrl,
        platform,
        platformHandle,
        organizationId: input.organizationId,
        connectedByUserId: input.connectedByUserId,
        gscAccountId: input.gscAccountId,
        connectedAccountEmail: sql`case
          when ${gscConnections.connectedByUserId} = ${input.connectedByUserId}
            and ${gscConnections.gscAccountId} = ${input.gscAccountId}
          then coalesce(${input.connectedAccountEmail}, ${gscConnections.connectedAccountEmail})
          else ${input.connectedAccountEmail}
        end`,
        updatedAt: sql`(current_timestamp)`,
      },
    })
    .returning();
  if (!row) {
    throw new Error("Failed to upsert gsc_connection");
  }
  return row;
}

async function deleteByProjectId(projectId: string): Promise<void> {
  await db
    .delete(gscConnections)
    .where(eq(gscConnections.projectId, projectId));
}

export const GscConnectionRepository = {
  getByProjectId,
  listByProjectIds, // playbook-seam
  upsert,
  deleteByProjectId,
};
