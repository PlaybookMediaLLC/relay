import { createAccessControl } from "better-auth/plugins/access";
import {
  adminAc,
  defaultStatements,
  memberAc,
  ownerAc,
} from "better-auth/plugins/organization/access";

// App-level resources layered on top of better-auth's built-in org statements
// (organization/member/invitation management, which the plugin's own endpoints
// already enforce). Spreading defaultStatements is required — a custom
// statement object otherwise REPLACES the built-in catalog and every plugin
// permission check fails.
const statement = {
  ...defaultStatements,
  // Subscribe, top-ups, Stripe portal, cancel. Owner-only.
  billing: ["manage"],
  // Create + archive/restore projects. Renames/settings stay open to all.
  // accessAll: open every project in the organization. Without it, a member
  // opens only the projects picked for them (member_projects).
  project: ["create", "delete", "accessAll"],
  // GSC/GA4 connect, re-point, disconnect.
  integration: ["manage"],
  // RFC-0007 6.4: approve the pull requests Relay opens. Owners hold it and
  // grant it per member with the approver role.
  publishing: ["approve"], // playbook-seam
} as const;

export const orgAccessControl = createAccessControl(statement);

export const orgRoles = {
  owner: orgAccessControl.newRole({
    ...ownerAc.statements,
    billing: ["manage"],
    project: ["create", "delete", "accessAll"],
    integration: ["manage"],
    publishing: ["approve"], // playbook-seam
  }),
  admin: orgAccessControl.newRole({
    ...adminAc.statements,
    project: ["create", "delete", "accessAll"],
    integration: ["manage"],
  }),
  // A teammate picked for specific projects: full research access inside
  // them, but no managing the org, billing, projects, or integrations.
  member: orgAccessControl.newRole({
    ...memberAc.statements,
  }),
  // RFC-0007 6.4: never a role on its own. An owner adds it to a member's
  // role ("admin,approver") through setMemberApproval, the only path that may.
  approver: orgAccessControl.newRole({ publishing: ["approve"] }), // playbook-seam
};

export type OrgPermissionRequest = Partial<{
  [K in keyof typeof statement]: Array<(typeof statement)[K][number]>;
}>;

const roleByName = new Map<string, (typeof orgRoles)[keyof typeof orgRoles]>(
  Object.entries(orgRoles),
);

const roleNames = (role: string) =>
  role
    .split(",")
    .map((name) => name.trim())
    .filter(Boolean);

/** Whether an owner granted this member approval (RFC-0007 6.4). */
export function hasApproverRole(role: string): boolean {
  return roleNames(role).includes("approver");
}

/** The member's role with the approver role added or removed. */
export function withApproverRole(role: string, approve: boolean): string {
  const others = roleNames(role).filter((name) => name !== "approver");
  return (approve ? [...others, "approver"] : others).join(",") || "member";
}

// better-auth stores multiple roles as one comma-separated string and unions
// permissions across them; mirror that here. Unknown role names fail closed.
export function hasOrgPermission(
  role: string,
  permissions: OrgPermissionRequest,
): boolean {
  const roles = roleNames(role)
    .map((name) => roleByName.get(name))
    .filter((candidate): candidate is NonNullable<typeof candidate> =>
      Boolean(candidate),
    );
  if (roles.length === 0) return false; // playbook-seam
  const entries: Array<[string, readonly string[]]> = [];
  for (const [resource, actions] of Object.entries(permissions)) {
    if (Array.isArray(actions) && actions.length > 0) {
      entries.push([resource, actions]);
    }
  }
  if (entries.length === 0) {
    return roles.some((candidate) => candidate.authorize(permissions).success);
  }
  // playbook-seam: check every requested resource/action against the union of
  // composite roles so multi-resource checks on "admin,approver" succeed.
  return entries.every(([resource, actions]) =>
    actions.every((action) =>
      roles.some(
        (candidate) =>
          candidate.authorize({
            [resource]: [action],
          } as OrgPermissionRequest).success,
      ),
    ),
  );
}
