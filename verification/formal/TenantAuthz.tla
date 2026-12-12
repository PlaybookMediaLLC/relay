---- MODULE TenantAuthz ----
EXTENDS FiniteSets, Naturals

(*
 * Formal specification of Relay's Multi-Tenant Isolation, Picked-Project Access,
 * Composite Role Authorization, Live Membership Revocation, and Ownership Transfer.
 *
 * Protected implementation:
 *   - src/lib/org-permissions.ts
 *   - src/server/features/projects/services/projects.ts
 *   - src/server/auth/repositories/TeamAccessRepository.ts
 *   - src/server/auth/ownership-transfer.ts
 *   - src/server/mcp/project-auth.ts
 *   - src/server/mcp/transport.ts
 *)

CONSTANTS
  AllowCrossTenantLeak \* FALSE in valid model; TRUE in deliberately defective model

VARIABLES
  memberOrg,        \* {"orgA", "orgB", "revoked"}
  memberRole,       \* {"owner", "admin", "admin,approver", "member", "member,approver"}
  pickedProjects,   \* subset of {"pA1", "pA2"} (only orgA projects valid)
  archivedProjects, \* subset of {"pA1", "pA2"} (at least 1 active orgA project)
  lastAccessResult  \* [ok: BOOLEAN, project: {"none","pA1","pA2","pB1"}]

vars == <<memberOrg, memberRole, pickedProjects, archivedProjects, lastAccessResult>>

OrgAProjects == {"pA1", "pA2"}
AllProjects == {"pA1", "pA2", "pB1"}

ProjectOrg(p) == IF p \in OrgAProjects THEN "orgA" ELSE "orgB"

HasAccessAll(role) == role \in {"owner", "admin", "admin,approver"}

CanAccessProject(org, role, picked, archived, p) ==
  /\ org /= "revoked"
  /\ org = ProjectOrg(p)
  /\ p \notin archived
  /\ (HasAccessAll(role) \/ p \in picked)

Init ==
  /\ memberOrg = "orgA"
  /\ memberRole = "member"
  /\ pickedProjects = {"pA1"}
  /\ archivedProjects = {}
  /\ lastAccessResult = [ok |-> FALSE, project |-> "none"]

\* Request access to a project (via server function, MCP tool, or raw route)
AccessProject(p) ==
  /\ p \in AllProjects
  /\ IF AllowCrossTenantLeak \/ CanAccessProject(memberOrg, memberRole, pickedProjects, archivedProjects, p)
     THEN lastAccessResult' = [ok |-> TRUE, project |-> p]
     ELSE lastAccessResult' = [ok |-> FALSE, project |-> p]
  /\ UNCHANGED <<memberOrg, memberRole, pickedProjects, archivedProjects>>

\* Atomic role + picked-projects change (TeamAccessRepository.setMemberAccess in runBatch)
\* Owner role can never be mutated by setMemberAccess (INC-006)
ChangeRoleAndPicks(newRole, newPicks) ==
  /\ memberOrg = "orgA"
  /\ memberRole /= "owner"
  /\ newRole \in {"admin", "admin,approver", "member", "member,approver"}
  /\ newPicks \subseteq OrgAProjects
  /\ memberRole' = newRole
  /\ pickedProjects' = IF HasAccessAll(newRole) THEN {} ELSE newPicks
  /\ lastAccessResult' = [ok |-> FALSE, project |-> "none"]
  /\ UNCHANGED <<memberOrg, archivedProjects>>

\* Ownership transfer promotes an active orgA member to owner and clears picked-project scope
TransferOwnership ==
  /\ memberOrg = "orgA"
  /\ memberRole /= "owner"
  /\ memberRole' = "owner"
  /\ pickedProjects' = {}
  /\ lastAccessResult' = [ok |-> FALSE, project |-> "none"]
  /\ UNCHANGED <<memberOrg, archivedProjects>>

\* Archive project (atomic guard: cannot archive the last active orgA project)
ArchiveProject(p) ==
  /\ p \in OrgAProjects
  /\ p \notin archivedProjects
  /\ Cardinality(OrgAProjects \ archivedProjects) > 1
  /\ archivedProjects' = archivedProjects \union {p}
  /\ lastAccessResult' = [ok |-> FALSE, project |-> "none"]
  /\ UNCHANGED <<memberOrg, memberRole, pickedProjects>>

\* Revoke membership (immediately blocks subsequent requests on live membership check)
RevokeMembership ==
  /\ memberOrg /= "revoked"
  /\ memberOrg' = "revoked"
  /\ lastAccessResult' = [ok |-> FALSE, project |-> "none"]
  /\ UNCHANGED <<memberRole, pickedProjects, archivedProjects>>

Next ==
  \/ \E p \in AllProjects : AccessProject(p)
  \/ \E r \in {"admin", "admin,approver", "member", "member,approver"},
        s \in SUBSET OrgAProjects : ChangeRoleAndPicks(r, s)
  \/ TransferOwnership
  \/ \E p \in OrgAProjects : ArchiveProject(p)
  \/ RevokeMembership

\* Safety Invariants
NoCrossTenantAccess ==
  lastAccessResult.ok => ProjectOrg(lastAccessResult.project) = memberOrg

RevokedNeverAuthorized ==
  memberOrg = "revoked" => ~lastAccessResult.ok

PickedProjectIsolation ==
  (lastAccessResult.ok /\ ~HasAccessAll(memberRole)) =>
    lastAccessResult.project \in pickedProjects

ArchivedNeverActiveAccess ==
  lastAccessResult.ok => lastAccessResult.project \notin archivedProjects

AtLeastOneActiveProject ==
  Cardinality(OrgAProjects \ archivedProjects) >= 1

OwnerPicksAlwaysEmpty ==
  memberRole = "owner" => pickedProjects = {}

Safety ==
  /\ NoCrossTenantAccess
  /\ RevokedNeverAuthorized
  /\ PickedProjectIsolation
  /\ ArchivedNeverActiveAccess
  /\ AtLeastOneActiveProject
  /\ OwnerPicksAlwaysEmpty

Spec == Init /\ [][Next]_vars
====
