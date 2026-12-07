# Production Incident Regression Workflow (ADR-011)

Every confirmed production or audit defect MUST produce a permanent improvement to Relay's verification system rather than a point patch.

## Mandatory 9-Step Loop

1. **Reproduce the defect**: Construct a deterministic reproduction showing the exact failure mode.
2. **Identify the root cause**: Trace the defect to its underlying invariant, boundary, or state-machine failure.
3. **Write a failing regression test first**: Verify the test fails against the defective implementation for the exact reason named.
4. **Fix the implementation**: Apply the minimal canonical fix (`ADR-001`) without weakening any other guarantee.
5. **Prove the regression test passes**: Execute the test suite and record the pass.
6. **Explain why existing verification missed it**: Identify the missing test layer (property, concurrency, adversarial, formal spec, migration, or static rule).
7. **Audit sibling modules**: Inspect every other module exposed to the same failure class (e.g., all callers of `autumn.customers.get`, all `startsWith(origin)` checks, all scheduled jobs sharing project locks).
8. **Extend systemic verification**: Add property-based, mutation, architectural, or formal checks so the entire failure class is caught automatically.
9. **Register the incident**: Append an entry to `verification/incidents.json` linking `fixedFiles`, `regressionTestFile`, exact `regressionTestName`, `goldenPaths`, and `invariants`, then run `pnpm verify:all`.

`verification/validate-registry.ts` verifies that every registered incident's regression test file and test name exist in the repository, and `verification/verify-integrity.ts` prevents silent removal.
