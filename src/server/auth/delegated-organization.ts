import { AuthRepository } from "@/server/auth/repositories/AuthRepository";
import { slugify, toHex } from "./org-slug";

// Every Cloudflare Access user on a deployment shares this one workspace. The
// id deliberately lacks the "delegated-" prefix so the legacy per-user pattern
// below can be matched (and merged) without excluding it.
export const SHARED_WORKSPACE_ORGANIZATION_ID = "shared-workspace";

// playbook-seam: memoize the idempotent shared-workspace upsert per isolate so
// every delegated/Every App request does not issue an unconditional DB write.
let sharedWorkspaceReady: Promise<string> | null = null;

export async function ensureSharedWorkspaceOrganization(): Promise<string> {
  if (!sharedWorkspaceReady) {
    sharedWorkspaceReady = AuthRepository.upsertDelegatedOrganization({
      id: SHARED_WORKSPACE_ORGANIZATION_ID,
      name: "Shared organization",
      slug: SHARED_WORKSPACE_ORGANIZATION_ID,
    })
      .then(() => SHARED_WORKSPACE_ORGANIZATION_ID)
      .catch((error: unknown) => {
        sharedWorkspaceReady = null;
        throw error;
      });
  }
  return sharedWorkspaceReady;
}

function getDelegatedOrganizationId(userId: string) {
  return `delegated-${userId}`;
}

function getDelegatedOrganizationName(email: string, userId: string) {
  return `${email.split("@")[0] || userId} organization`;
}

function getDelegatedOrganizationSlug(email: string, userId: string) {
  const slugSource = email.split("@")[0] || userId;
  return `delegated-${slugify(slugSource)}-${toHex(userId)}`;
}

export async function ensureDelegatedOrganizationForUser(
  userId: string,
  email: string,
) {
  const organizationId = getDelegatedOrganizationId(userId);
  const name = getDelegatedOrganizationName(email, userId);
  const slug = getDelegatedOrganizationSlug(email, userId);

  await AuthRepository.upsertDelegatedOrganization({
    id: organizationId,
    name,
    slug,
  });

  return organizationId;
}
