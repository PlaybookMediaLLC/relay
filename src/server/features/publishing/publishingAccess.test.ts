import { beforeEach, describe, expect, it, vi } from "vitest";
import type { EnsuredProject } from "@/middleware/ensure-user/types";
import { authorize as authorizeOpportunity } from "@/server/features/opportunities/services/opportunityAccess";
import { authorizePublishing } from "./publishingAccess";

const mocks = vi.hoisted(() => ({
  getAccessibleProject: vi.fn(),
}));

vi.mock("cloudflare:workers", () => ({ env: {} }));
vi.mock("@/server/features/projects/services/projects", () => ({
  getAccessibleProject: mocks.getAccessibleProject,
}));

const projectFixture: EnsuredProject = {
  id: "project_1",
  organizationId: "org_1",
  name: "Acme",
  brandName: null,
  domain: "acme.test",
  locationCode: 2840,
  languageCode: "en",
  createdAt: "2026-01-01T00:00:00.000Z",
  archivedAt: null,
  aiResearchKeywords: null,
  indexnowKey: null,
};

beforeEach(() => {
  mocks.getAccessibleProject.mockResolvedValue(projectFixture);
});

describe("project access short-circuit when middleware already verified project", () => {
  it("skips redundant getAccessibleProject lookup when context.project matches projectId", async () => {
    const context = {
      organizationId: "org_1",
      userId: "user_1",
      role: "owner",
      project: projectFixture,
    };

    await authorizePublishing(context, "project_1");
    const resolved = await authorizeOpportunity(context, "project_1");

    expect(resolved).toBe(projectFixture);
    expect(mocks.getAccessibleProject).not.toHaveBeenCalled();
  });

  it("still enforces integration:manage permission when context.project matches", async () => {
    const context = {
      organizationId: "org_1",
      userId: "user_1",
      role: "member",
      project: projectFixture,
    };

    await expect(
      authorizePublishing(context, "project_1", true),
    ).rejects.toThrow("Your organization role does not allow this action.");
    expect(mocks.getAccessibleProject).not.toHaveBeenCalled();
  });

  it("falls back to getAccessibleProject when context.project is missing or targets another project", async () => {
    mocks.getAccessibleProject.mockResolvedValueOnce(null);

    await expect(
      authorizePublishing(
        {
          organizationId: "org_1",
          userId: "user_1",
          role: "owner",
          project: projectFixture,
        },
        "project_other",
      ),
    ).rejects.toThrow("Project not found.");
    expect(mocks.getAccessibleProject).toHaveBeenCalledTimes(1);

    mocks.getAccessibleProject.mockResolvedValueOnce(null);
    await expect(
      authorizeOpportunity(
        {
          organizationId: "org_1",
          userId: "user_1",
          role: "owner",
        },
        "project_other",
      ),
    ).rejects.toThrow("Project not found.");
    expect(mocks.getAccessibleProject).toHaveBeenCalledTimes(2);
  });
});
