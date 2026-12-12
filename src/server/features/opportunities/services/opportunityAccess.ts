import type { EnsuredUserContext } from "@/middleware/ensure-user/types";
import { getAccessibleProject } from "@/server/features/projects/services/projects";
import { AppError } from "@/server/lib/errors";
import { OpportunityRepository } from "../repositories/OpportunityRepository";

export type OpportunityContext = Pick<
  EnsuredUserContext,
  "organizationId" | "userId" | "role" | "project"
>;

/** The project must be accessible to the caller in their organization. */
export async function authorize(
  context: OpportunityContext,
  projectId: string,
) {
  if (context.project?.id === projectId) return context.project;
  const project = await getAccessibleProject(context, projectId);
  if (!project) throw new AppError("NOT_FOUND", "Project not found.");
  return project;
}

export async function get(
  context: OpportunityContext,
  projectId: string,
  opportunityId: string,
) {
  await authorize(context, projectId);
  const detail = await OpportunityRepository.getDetail(
    projectId,
    opportunityId,
  );
  if (!detail) throw new AppError("NOT_FOUND", "Opportunity not found.");
  return detail;
}
