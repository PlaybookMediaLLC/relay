# Architectural Decision Records (Core Laws)

These ADRs establish the non-negotiable architectural laws of Relay. Every mechanically verifiable law is enforced in CI by `.oxlintrc.json`, `verification/enforce-architecture.ts`, `verification/validate-registry.ts`, `verification/verify-integrity.ts`, and targeted automated test suites.

| ADR                                                         | Title                                                           | Enforcement Mechanism                                                                                                                    |
| ----------------------------------------------------------- | --------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| [ADR-001](ADR-001-one-canonical-implementation.md)          | One Canonical Implementation per Business Capability            | `verification/enforce-architecture.ts`, `verification/validate-registry.ts`, Knip                                                        |
| [ADR-002](ADR-002-explicit-architectural-boundaries.md)     | One Authoritative Owner per Concept & Explicit Layer Boundaries | `.oxlintrc.json`, `verification/enforce-architecture.ts`, `scripts/elmo-submodule.mjs`                                                   |
| [ADR-003](ADR-003-business-invariant-preservation.md)       | Business Invariant Preservation at Trusted Boundaries           | `verification/invariants.json`, `verification/validate-registry.ts`, invariant suites                                                    |
| [ADR-004](ADR-004-golden-path-verification.md)              | Golden Path Registry & Mandatory Multi-Layer Verification       | `verification/golden-paths.json`, `verification/validate-registry.ts`, `verification/impact-analysis.ts`                                 |
| [ADR-005](ADR-005-spec-to-implementation-conformance.md)    | Formal Specification-to-Implementation Conformance              | `verification/formal/`, `verification/spec-mappings.json`, `verification/check-spec-conformance.ts`                                      |
| [ADR-006](ADR-006-database-integrity-and-migrations.md)     | Dual-Dialect Database Integrity, Atomicity & Safe Migrations    | `src/db/schema-parity.test.ts`, `verification/check-migrations.ts`, `verification/tests/migrations-integrity.test.ts`                    |
| [ADR-007](ADR-007-authorization-at-trusted-boundaries.md)   | Authorization & Tenant Isolation at Trusted Boundaries          | `verification/enforce-architecture.ts`, `verification/tests/adversarial-security.test.ts`, `tests/mcp-tenant-isolation.spec.ts`          |
| [ADR-008](ADR-008-idempotency-and-concurrency.md)           | Idempotency, Concurrency & Distributed-System Correctness       | `verification/formal/`, `verification/tests/concurrency-resilience.test.ts`, `src/server/workflows/`                                     |
| [ADR-009](ADR-009-billing-fail-closed-and-integer-money.md) | Billing Fail-Closed & Integer Money Invariants                  | `verification/enforce-architecture.ts`, `verification/tests/property-boundary.test.ts`, `verification/mutation/`                         |
| [ADR-010](ADR-010-backward-compatibility-and-contracts.md)  | Backward Compatibility & API/MCP Contract Stability             | `verification/tests/contracts.test.ts`, `src/server/mcp/output-schema-contract.test.ts`                                                  |
| [ADR-011](ADR-011-mandatory-incident-regression-loop.md)    | Mandatory Regression Tests for Confirmed Defects                | `verification/incidents.json`, `verification/validate-registry.ts`                                                                       |
| [ADR-012](ADR-012-verification-integrity.md)                | Verification Infrastructure Integrity & Anti-Circumvention      | `verification/verify-integrity.ts`, `.github/CODEOWNERS`, CI required checks                                                             |
| [ADR-013](ADR-013-safe-dependency-and-outbound-security.md) | Safe Dependency Management & Outbound Security Boundaries       | `security/tests/dependency-regressions.test.mjs`, `verification/tests/adversarial-security.test.ts`, `vite-plugin-lean-worker-bundle.ts` |

## Authorizing an Intentional Architectural Change

An intentional change to any law above requires:

1. Updating or superseding the relevant ADR in the same pull request with explicit rationale and trade-offs.
2. Updating the corresponding registry, formal specification, and mechanical enforcement rule together (never by disabling or weakening checks silently).
3. Explicit maintainer (`CODEOWNERS`) approval on the ADR, enforcement config, and `verification/` control plane.
