# `src/server/features/` Agent Guidance

- **Layering:** Follow `src/serverFunctions/` (auth middleware + Zod `.validator()`) → `src/server/features/<feature>/services/` (business rules, billing, orchestration) → `src/server/features/<feature>/repositories/` (Drizzle SQL). Never import `src/client/` from `src/server/`.
- **Tenant scoping:** Take `organizationId`, `projectId`, and `userId` from verified context and pass them directly into repository queries (`WHERE organization_id = ... AND project_id = ...`). Never fetch unscoped rows and filter in JS.
- **Composite roles:** Always check permissions with `hasOrgPermission(role, ...)` (`src/lib/org-permissions.ts`), never string equality against `role` (`"member,approver"` is valid).
- **Cross-feature access:** Prefer calling another feature's service over reaching into its private repository internals so authorization, caching, and invariants stay intact.
- **State-machine changes:** Changes to opportunity approval, publishing checkpoints, experiments, or revert eligibility must stay aligned with `verification/formal/OpportunityLifecycle.tla`.
