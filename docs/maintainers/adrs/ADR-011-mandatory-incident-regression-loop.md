# ADR-011: Mandatory Regression Tests for Confirmed Defects

- **Status**: Accepted
- **Scope**: `verification/incidents.json`, `docs/maintainers/verification/INCIDENT-REGRESSION-WORKFLOW.md`

## The Architectural Law

Every confirmed production or audit-discovered defect MUST:

1. Be reproduced with a regression test that fails against the defective implementation and passes after the fix.
2. Trigger a sibling-module audit for the same class of failure.
3. Be registered in `verification/incidents.json`, linked to its root cause, permanent regression test, affected golden paths, and business invariants.

## Why It Exists

Fixing a symptom without locking the failure class guarantees regressions under future developer or agent edits.

## What Violates It

- Fixing a confirmed bug without adding a permanent regression test that would fail on the old code.
- Removing or skipping an existing incident regression test.
- Registering an incident pointing to a non-existent test, golden path, or invariant.

## Mechanical Enforcement

- `verification/validate-registry.ts` validates every entry in `verification/incidents.json` (existing test file, existing test pattern/name, valid golden paths & invariants).
- `verification/verify-integrity.ts` prevents removal of registered incident entries or their regression tests.

## Enforcement Tests

- `verification/tests/registry-validation.test.ts`
- `verification/tests/verification-integrity.test.ts`

## Authorizing an Intentional Change

An incident regression entry may only be retired if the entire underlying feature is deleted, accompanied by an authorized update to `verification/incidents.json` and `verification/integrity-baseline.json` reviewed by `CODEOWNERS`.
