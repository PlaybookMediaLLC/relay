import { createMiddleware } from "@tanstack/react-start";
import { z } from "zod";
import { AppError } from "@/server/lib/errors";
import { enrichRequestContext } from "@/server/lib/requestContext";
import { errorHandlingMiddleware } from "@/middleware/errorHandling";
import type { EnsuredUserContext } from "@/middleware/ensure-user/types";
import { ensureUserMiddleware } from "@/middleware/ensureUser";

import {
  organizationIdSchema,
  projectIdSchema,
  userIdSchema,
} from "@/shared/ids";

const ensuredProjectSchema: z.ZodType<
  NonNullable<EnsuredUserContext["project"]>
> = z.object({
  id: projectIdSchema,
  organizationId: organizationIdSchema,
  name: z.string(),
  brandName: z.string().nullable(),
  domain: z.string().nullable(),
  locationCode: z.number().int(),
  languageCode: z.string(),
  createdAt: z.string(),
  archivedAt: z.string().nullable(),
  aiResearchKeywords: z.string().nullable(),
  indexnowKey: z.string().nullable(),
});

const ensuredUserContextSchema: z.ZodType<EnsuredUserContext> = z.object({
  userId: userIdSchema,
  userEmail: z.string(),
  emailVerified: z.boolean(),
  organizationId: organizationIdSchema,
  role: z.string(),
  project: ensuredProjectSchema.optional(),
});

function getAuthenticatedContext(context: unknown): EnsuredUserContext {
  const result = ensuredUserContextSchema.safeParse(context);
  if (!result.success) {
    throw new AppError(
      "INTERNAL_ERROR",
      "Authenticated server function context missing",
    );
  }
  return result.data;
}

export const globalServerFunctionMiddleware = [
  errorHandlingMiddleware,
  ensureUserMiddleware,
] as const;

export const requireAuthenticatedContext = [
  createMiddleware({ type: "function" }).server(async ({ next, context }) => {
    const authenticatedContext = getAuthenticatedContext(context);
    enrichRequestContext({
      organizationId: authenticatedContext.organizationId,
      userId: authenticatedContext.userId,
      projectId: authenticatedContext.project?.id,
    });

    return next({
      context: authenticatedContext,
    });
  }),
] as const;

export const requireProjectContext = [
  createMiddleware({ type: "function" }).server(async ({ next, context }) => {
    const authenticatedContext = getAuthenticatedContext(context);

    if (!authenticatedContext.project) {
      throw new AppError(
        "INTERNAL_ERROR",
        "Project context missing from authenticated server function",
      );
    }

    enrichRequestContext({
      organizationId: authenticatedContext.organizationId,
      userId: authenticatedContext.userId,
      projectId: authenticatedContext.project.id,
    });

    return next({
      context: {
        ...authenticatedContext,
        project: authenticatedContext.project,
        projectId: authenticatedContext.project.id,
      },
    });
  }),
] as const;
