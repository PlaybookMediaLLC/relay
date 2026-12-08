import { z } from "zod";

/**
 * Branded entity ID schemas (Zod v4).
 *
 * Branded IDs are assignable to `string` for backwards compatibility with
 * existing Drizzle/API callers, while preventing accidental cross-assignment
 * (e.g. passing an OrganizationId where a ProjectId is expected) at compile time.
 */
export const organizationIdSchema = z.string().min(1).brand<"OrganizationId">();
export type OrganizationId = z.infer<typeof organizationIdSchema>;

export const projectIdSchema = z.string().min(1).brand<"ProjectId">();
export type ProjectId = z.infer<typeof projectIdSchema>;

export const userIdSchema = z.string().min(1).brand<"UserId">();
export type UserId = z.infer<typeof userIdSchema>;

export const opportunityIdSchema = z.string().min(1).brand<"OpportunityId">();
export type OpportunityId = z.infer<typeof opportunityIdSchema>;

export const proposalIdSchema = z.string().min(1).brand<"ProposalId">();
export type ProposalId = z.infer<typeof proposalIdSchema>;

export const experimentIdSchema = z.string().min(1).brand<"ExperimentId">();
export type ExperimentId = z.infer<typeof experimentIdSchema>;
