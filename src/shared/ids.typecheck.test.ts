import { describe, expect, it } from "vitest";
import {
  experimentIdSchema,
  opportunityIdSchema,
  organizationIdSchema,
  projectIdSchema,
  proposalIdSchema,
  userIdSchema,
  type ExperimentId,
  type OpportunityId,
  type OrganizationId,
  type ProjectId,
  type ProposalId,
  type UserId,
} from "./ids";

function acceptOrganizationId(id: OrganizationId): string {
  return id;
}

function acceptProjectId(id: ProjectId): string {
  return id;
}

function acceptUserId(id: UserId): string {
  return id;
}

function acceptOpportunityId(id: OpportunityId): string {
  return id;
}

function acceptProposalId(id: ProposalId): string {
  return id;
}

function acceptExperimentId(id: ExperimentId): string {
  return id;
}

describe("branded entity IDs", () => {
  it("parses non-empty IDs and rejects empty strings at runtime", () => {
    const orgId = organizationIdSchema.parse("org-1");
    const projId = projectIdSchema.parse("proj-1");
    const usrId = userIdSchema.parse("user-1");
    const oppId = opportunityIdSchema.parse("opp-1");
    const propId = proposalIdSchema.parse("prop-1");
    const expId = experimentIdSchema.parse("exp-1");

    expect(acceptOrganizationId(orgId)).toBe("org-1");
    expect(acceptProjectId(projId)).toBe("proj-1");
    expect(acceptUserId(usrId)).toBe("user-1");
    expect(acceptOpportunityId(oppId)).toBe("opp-1");
    expect(acceptProposalId(propId)).toBe("prop-1");
    expect(acceptExperimentId(expId)).toBe("exp-1");

    expect(organizationIdSchema.safeParse("").success).toBe(false);
    expect(projectIdSchema.safeParse("").success).toBe(false);
    expect(userIdSchema.safeParse("").success).toBe(false);
  });

  it("prevents cross-assigning branded entity IDs at compile time", () => {
    const orgId = organizationIdSchema.parse("org-1");
    const projId = projectIdSchema.parse("proj-1");
    const usrId = userIdSchema.parse("user-1");
    const oppId = opportunityIdSchema.parse("opp-1");
    const propId = proposalIdSchema.parse("prop-1");
    const expId = experimentIdSchema.parse("exp-1");

    // @ts-expect-error OrganizationId must not be assignable to ProjectId
    acceptProjectId(orgId);
    // @ts-expect-error ProjectId must not be assignable to OrganizationId
    acceptOrganizationId(projId);
    // @ts-expect-error UserId must not be assignable to OrganizationId
    acceptOrganizationId(usrId);
    // @ts-expect-error OpportunityId must not be assignable to ProposalId
    acceptProposalId(oppId);
    // @ts-expect-error ProposalId must not be assignable to ExperimentId
    acceptExperimentId(propId);
    // @ts-expect-error ExperimentId must not be assignable to OpportunityId
    acceptOpportunityId(expId);
    // @ts-expect-error plain string must not satisfy a branded ID parameter
    acceptProjectId("raw-string");

    expect(orgId).not.toBe(projId);
  });
});
