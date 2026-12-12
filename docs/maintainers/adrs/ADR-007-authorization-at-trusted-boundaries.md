# ADR-007: Authorization & Tenant Isolation at Trusted Boundaries

- **Status**: Accepted
- **Scope**: `src/middleware/**`, `src/serverFunctions/**`, `src/server/mcp/**`, `src/server/auth/**`, `src/routes/api/**`, `src/lib/org-permissions.ts`

## The Architectural Law

1. `organizationId`, `projectId`, `userId`, and `role` MUST be derived from verified server context (`requireProjectContext`, `requireAuthenticatedContext`, `withMcpProjectAuth`, verified session/JWT/API-key + live `member` lookup), NEVER trusted from client input.
2. Authorizing access to a project MUST pass through `ProjectService.getAccessibleProject` (or `listProjects`) so restricted `member` callers can access ONLY projects assigned in `member_projects`.
3. Composite roles (`"admin,approver"`) MUST authorize multi-resource permission requests against the union of all granted roles (`hasOrgPermission`), failing closed on any unknown role or missing action.
4. Every project-scoped MCP tool MUST wrap its handler in `withMcpProjectAuth`, and every MCP server tool MUST register through `instrumentMcpToolHandler`.
5. Webhooks and internal routes MUST verify constant-time HMAC signatures against the raw request body before parsing or mutating state.

## Why It Exists

Cross-tenant data access (BOLA/IDOR), privilege escalation, and webhook forgery are P0 security breaches.

## What Violates It

- Accepting `organizationId` or `userId` from request input to scope DB queries.
- Fetching a resource by bare ID without verifying tenant/project ownership.
- Using `ProjectRepository.getProjectForOrganization` at an external trust boundary without `getAccessibleProject`.
- Evaluating composite roles with a single-role `.some()` check that fails on multi-resource checks or fails open on unknown roles.
- Registering an MCP tool without `instrumentMcpToolHandler`, or a project-scoped MCP tool without `withMcpProjectAuth`.

## Mechanical Enforcement

- `verification/enforce-architecture.ts` (`ADR-007/mcp-project-auth`, `ADR-007/mcp-instrumented-handler`, `ADR-007/server-function-auth`).
- `verification/tests/adversarial-security.test.ts` (cross-tenant, BOLA, RBAC, webhook forgery, replay).
- `tests/mcp-tenant-isolation.spec.ts` (end-to-end OAuth + API-key multi-tenant matrix).

## Enforcement Tests

- `verification/tests/adversarial-security.test.ts`
- `verification/tests/cross-module.test.ts`
- `src/server/features/projects/services/projectAccess.test.ts`
- `src/server/mcp/project-auth.test.ts`

## Authorizing an Intentional Change

Any new public/unauthenticated route or auth-boundary exception MUST be explicitly documented in the route file, registered in `verification/golden-paths.json`, and reviewed by `CODEOWNERS`.
