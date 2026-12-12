import {
  and,
  eq,
  inArray,
  isNull,
  notExists,
  or,
  sql,
  type Column,
} from "drizzle-orm";
import type { runBatch } from "@/db/runBatch";
import {
  accessibilityFixChecks,
  agencyClientLinks,
  auditEvents,
  ciCheckIgnores,
  ciPreviewHosts,
  ciTokens,
  contentBriefs,
  crawlerCredentials,
  docsSettings,
  experimentDeploymentSignals,
  githubAppInstallations,
  growthEmailPreferences,
  growthExperiments,
  growthNotificationReads,
  growthSchedules,
  measurementRuns,
  monitoredPages,
  opportunities,
  opportunityDecisions,
  opportunityInvestigations,
  opportunityRuns,
  opportunityTickets,
  organization,
  organizationBranding,
  performanceLabChecks,
  projectConversionEvents,
  projectPublishingApprovers,
  proposalApprovals,
  proposalDrafts,
  protectionEnrollments,
  protectionScopeChanges,
  publishingConnections,
  revenueConnections,
  spendLedger,
  spendLimits,
  splitTests,
  supportSources,
  verification,
  workSettings,
} from "@/db/schema";
import { expiredAppStates } from "@/server/features/publishing/githubAppState";

type BatchExecutor = Parameters<Parameters<typeof runBatch>[0]>[0];

/**
 * Relay's statements in upstream's erase batch
 * (AccountDeletionRepository.eraseUser), after the workspaces are deleted.
 * These Relay columns name a user without a foreign key, so nothing cascades
 * to them: in a workspace that stays, they name `to` instead. Rows that only
 * describe the user go.
 *
 * Not opportunity_proposals.created_by: the proposal's change hash binds it
 * (proposalFingerprint), so a new author would block its publication.
 */
export function relayErasureStatements(
  tx: BatchExecutor,
  input: { userId: string; organizationIds: string[] },
  to: string,
) {
  const { userId, organizationIds } = input;
  // audit_events and spend_ledger have no foreign key to the workspace.
  const erased = (column: Column) =>
    and(
      inArray(column, organizationIds),
      notExists(
        tx
          .select({ id: organization.id })
          .from(organization)
          .where(eq(organization.id, column)),
      ),
    );
  return [
    // The user's personal GitHub token stops acting for a workspace that
    // stays, as upstream deletes their Google connections.
    tx
      .update(publishingConnections)
      .set({ revokedAt: new Date().toISOString(), encryptedToken: null })
      .where(
        and(
          eq(publishingConnections.createdBy, userId),
          eq(publishingConnections.transport, "pat"),
          isNull(publishingConnections.revokedAt),
        ),
      ),
    tx
      .update(accessibilityFixChecks)
      .set({ checkedBy: to })
      .where(eq(accessibilityFixChecks.checkedBy, userId)),
    tx
      .update(agencyClientLinks)
      .set({
        requestedByUserId: sql`case when ${agencyClientLinks.requestedByUserId} = ${userId} then ${to} else ${agencyClientLinks.requestedByUserId} end`,
        acceptedByUserId: sql`case when ${agencyClientLinks.acceptedByUserId} = ${userId} then ${to} else ${agencyClientLinks.acceptedByUserId} end`,
        endedByUserId: sql`case when ${agencyClientLinks.endedByUserId} = ${userId} then ${to} else ${agencyClientLinks.endedByUserId} end`,
      })
      .where(
        or(
          eq(agencyClientLinks.requestedByUserId, userId),
          eq(agencyClientLinks.acceptedByUserId, userId),
          eq(agencyClientLinks.endedByUserId, userId),
        ),
      ),
    tx
      .update(auditEvents)
      .set({ actorId: to })
      .where(eq(auditEvents.actorId, userId)),
    tx
      .update(ciCheckIgnores)
      .set({ createdBy: to })
      .where(eq(ciCheckIgnores.createdBy, userId)),
    tx
      .update(ciPreviewHosts)
      .set({ createdBy: to })
      .where(eq(ciPreviewHosts.createdBy, userId)),
    tx
      .update(ciTokens)
      .set({ createdBy: to })
      .where(eq(ciTokens.createdBy, userId)),
    tx
      .update(contentBriefs)
      .set({ createdBy: to })
      .where(eq(contentBriefs.createdBy, userId)),
    tx
      .update(crawlerCredentials)
      .set({ createdByUserId: to })
      .where(eq(crawlerCredentials.createdByUserId, userId)),
    tx
      .update(docsSettings)
      .set({ updatedBy: to })
      .where(eq(docsSettings.updatedBy, userId)),
    tx
      .update(experimentDeploymentSignals)
      .set({ createdBy: to })
      .where(eq(experimentDeploymentSignals.createdBy, userId)),
    tx
      .update(githubAppInstallations)
      .set({ createdBy: to })
      .where(eq(githubAppInstallations.createdBy, userId)),
    tx
      .update(growthExperiments)
      .set({
        createdBy: sql`case when ${growthExperiments.createdBy} = ${userId} then ${to} else ${growthExperiments.createdBy} end`,
        deploymentConfirmedBy: sql`case when ${growthExperiments.deploymentConfirmedBy} = ${userId} then ${to} else ${growthExperiments.deploymentConfirmedBy} end`,
      })
      .where(
        or(
          eq(growthExperiments.createdBy, userId),
          eq(growthExperiments.deploymentConfirmedBy, userId),
        ),
      ),
    tx
      .update(growthSchedules)
      .set({
        ownerUserId: sql`case when ${growthSchedules.ownerUserId} = ${userId} then ${to} else ${growthSchedules.ownerUserId} end`,
        updatedBy: sql`case when ${growthSchedules.updatedBy} = ${userId} then ${to} else ${growthSchedules.updatedBy} end`,
      })
      .where(
        or(
          eq(growthSchedules.ownerUserId, userId),
          eq(growthSchedules.updatedBy, userId),
        ),
      ),
    tx
      .update(measurementRuns)
      .set({ requestedBy: to })
      .where(eq(measurementRuns.requestedBy, userId)),
    tx
      .update(monitoredPages)
      .set({
        addedBy: sql`case when ${monitoredPages.addedBy} = ${userId} then ${to} else ${monitoredPages.addedBy} end`,
        removedBy: sql`case when ${monitoredPages.removedBy} = ${userId} then ${to} else ${monitoredPages.removedBy} end`,
      })
      .where(
        or(
          eq(monitoredPages.addedBy, userId),
          eq(monitoredPages.removedBy, userId),
        ),
      ),
    tx
      .update(opportunities)
      .set({ ownerUserId: to })
      .where(eq(opportunities.ownerUserId, userId)),
    tx
      .update(opportunityDecisions)
      .set({ actorUserId: to })
      .where(eq(opportunityDecisions.actorUserId, userId)),
    tx
      .update(opportunityInvestigations)
      .set({ createdBy: to })
      .where(eq(opportunityInvestigations.createdBy, userId)),
    tx
      .update(opportunityRuns)
      .set({ requestedBy: to })
      .where(eq(opportunityRuns.requestedBy, userId)),
    tx
      .update(opportunityTickets)
      .set({ createdBy: to })
      .where(eq(opportunityTickets.createdBy, userId)),
    tx
      .update(organizationBranding)
      .set({ updatedByUserId: to })
      .where(eq(organizationBranding.updatedByUserId, userId)),
    tx
      .update(performanceLabChecks)
      .set({ ranBy: to })
      .where(eq(performanceLabChecks.ranBy, userId)),
    tx
      .update(projectConversionEvents)
      .set({ createdBy: to })
      .where(eq(projectConversionEvents.createdBy, userId)),
    tx
      .update(projectPublishingApprovers)
      .set({ grantedByUserId: to })
      .where(eq(projectPublishingApprovers.grantedByUserId, userId)),
    tx
      .update(proposalApprovals)
      .set({ actorUserId: to })
      .where(eq(proposalApprovals.actorUserId, userId)),
    tx
      .update(proposalDrafts)
      .set({ createdBy: to })
      .where(eq(proposalDrafts.createdBy, userId)),
    tx
      .update(protectionEnrollments)
      .set({
        reviewerUserId: sql`case when ${protectionEnrollments.reviewerUserId} = ${userId} then ${to} else ${protectionEnrollments.reviewerUserId} end`,
        createdBy: sql`case when ${protectionEnrollments.createdBy} = ${userId} then ${to} else ${protectionEnrollments.createdBy} end`,
        updatedBy: sql`case when ${protectionEnrollments.updatedBy} = ${userId} then ${to} else ${protectionEnrollments.updatedBy} end`,
      })
      .where(
        or(
          eq(protectionEnrollments.reviewerUserId, userId),
          eq(protectionEnrollments.createdBy, userId),
          eq(protectionEnrollments.updatedBy, userId),
        ),
      ),
    tx
      .update(protectionScopeChanges)
      .set({ changedBy: to })
      .where(eq(protectionScopeChanges.changedBy, userId)),
    tx
      .update(publishingConnections)
      .set({ createdBy: to })
      .where(eq(publishingConnections.createdBy, userId)),
    tx
      .update(revenueConnections)
      .set({ createdBy: to })
      .where(eq(revenueConnections.createdBy, userId)),
    tx
      .update(spendLedger)
      .set({ actor: to })
      .where(eq(spendLedger.actor, userId)),
    tx
      .update(spendLimits)
      .set({ updatedBy: to })
      .where(eq(spendLimits.updatedBy, userId)),
    tx
      .update(splitTests)
      .set({ createdBy: to })
      .where(eq(splitTests.createdBy, userId)),
    tx
      .update(supportSources)
      .set({ createdBy: to })
      .where(eq(supportSources.createdBy, userId)),
    tx
      .update(workSettings)
      .set({ updatedBy: to })
      .where(eq(workSettings.updatedBy, userId)),
    tx
      .delete(growthEmailPreferences)
      .where(eq(growthEmailPreferences.userId, userId)),
    tx
      .delete(growthNotificationReads)
      .where(eq(growthNotificationReads.userId, userId)),
    // A GitHub App install state names the user in its value. States last 10
    // minutes and erasure comes 14 days after the request, so theirs expired.
    tx.delete(verification).where(expiredAppStates()),
    ...(organizationIds.length > 0
      ? [
          tx.delete(auditEvents).where(erased(auditEvents.organizationId)),
          tx.delete(spendLedger).where(erased(spendLedger.organizationId)),
        ]
      : []),
  ];
}
