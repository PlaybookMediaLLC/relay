import { and, desc, eq, inArray, ne } from "drizzle-orm";
import { db } from "@/db";
import { runBatch } from "@/db/runBatch";
import { growthNotificationReads, growthNotifications } from "@/db/schema";
import { ProjectService } from "@/server/features/projects/services/ProjectService";

// RFC-0008 5.10: the organization's in-app notifications, newest first, with
// each member's own read state.
const LIST_LIMIT = 50;
type Viewer = { organizationId: string; userId: string; role: string };

async function list(viewer: Viewer) {
  const limited = await ProjectService.isLimitedToPickedProjects(viewer.role);
  const projectIds = limited
    ? (await ProjectService.listProjects(viewer)).map((project) => project.id)
    : null;
  if (projectIds && projectIds.length === 0) {
    return { items: [], unread: 0 };
  }
  const rows = await db
    .select({
      id: growthNotifications.id,
      projectId: growthNotifications.projectId,
      kind: growthNotifications.kind,
      title: growthNotifications.title,
      body: growthNotifications.body,
      linkPath: growthNotifications.linkPath,
      createdAt: growthNotifications.createdAt,
      readAt: growthNotificationReads.readAt,
    })
    .from(growthNotifications)
    .leftJoin(
      growthNotificationReads,
      and(
        eq(growthNotificationReads.notificationId, growthNotifications.id),
        eq(growthNotificationReads.userId, viewer.userId),
      ),
    )
    .where(
      and(
        eq(growthNotifications.organizationId, viewer.organizationId),
        projectIds
          ? inArray(growthNotifications.projectId, projectIds)
          : undefined,
        limited ? ne(growthNotifications.linkPath, "/billing") : undefined,
      ),
    )
    .orderBy(desc(growthNotifications.createdAt), desc(growthNotifications.id))
    .limit(LIST_LIMIT);
  return {
    items: rows,
    unread: rows.filter((row) => !row.readAt).length,
  };
}

async function markAllRead(viewer: Viewer) {
  const unread = (await list(viewer)).items.filter((row) => !row.readAt);
  if (!unread.length) return;
  const readAt = new Date().toISOString();
  await runBatch((tx) =>
    unread.map((row) =>
      tx
        .insert(growthNotificationReads)
        .values({
          id: crypto.randomUUID(),
          projectId: row.projectId,
          notificationId: row.id,
          userId: viewer.userId,
          readAt,
        })
        .onConflictDoNothing(),
    ),
  );
}

export const NotificationService = { list, markAllRead };
