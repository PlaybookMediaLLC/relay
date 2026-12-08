import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  checkSuppressionComments,
  checkTestFileIntegrity,
  integrityBaselineSchema,
  verifyAgentsMdPreservation,
  verifyIntegrity,
} from "../verify-integrity";

describe("Verification infrastructure integrity & AGENTS.md preservation (ADR-012)", () => {
  const root = process.cwd();

  it("passes live integrity verification across AGENTS.md, skills symlinks, doc paths, registries, tests, oxlint, CI, CODEOWNERS, and mutation baselines", () => {
    const result = verifyIntegrity(root);
    expect(result.violations).toEqual([]);
    expect(result.ok).toBe(true);
    expect(result.metrics.agentsWithinSizeBudget).toBe(true);
    expect(result.metrics.agentsMdBytes).toBeLessThanOrEqual(16_000);
    expect(result.metrics.agentsMandatorySectionPresent).toBe(true);
  });

  it("detects AGENTS.md size bloat and removal of mandatory semantic clauses", () => {
    const baseline = integrityBaselineSchema.parse(
      JSON.parse(
        readFileSync(
          path.join(root, "verification/integrity-baseline.json"),
          "utf8",
        ),
      ) as unknown,
    );
    const liveAgents = readFileSync(path.join(root, "AGENTS.md"));

    // Bloating past maxAgentsMdBytes fails anti-truncation budget
    const bloated = Buffer.concat([
      liveAgents,
      Buffer.from("x".repeat(baseline.maxAgentsMdBytes + 10)),
    ]);
    const bloatResult = verifyAgentsMdPreservation(bloated, baseline);
    expect(bloatResult.withinBudget).toBe(false);
    expect(
      bloatResult.violations.some((v) => v.code === "AGENTS_MD_TOO_LARGE"),
    ).toBe(true);

    // Stripping mandatory verification section fails semantic clause check
    const stripped = Buffer.from(
      liveAgents
        .toString("utf8")
        .split(baseline.requiredAgentsSectionHeading)[0] ?? "",
    );
    const sectionResult = verifyAgentsMdPreservation(stripped, baseline);
    expect(sectionResult.sectionPresent).toBe(false);
    expect(
      sectionResult.violations.some(
        (v) => v.code === "AGENTS_VERIFICATION_SECTION_MISSING",
      ),
    ).toBe(true);
    expect(
      sectionResult.violations.some(
        (v) => v.code === "AGENTS_MANDATORY_CLAUSE_MISSING",
      ),
    ).toBe(true);
  });

  it("detects skipped tests, empty tests, zero-assertion tests, and unreasoned lint/TS suppressions", () => {
    const skippedSample = `${["it", "skip"].join(".")}("disabled", () => { expect(1).toBe(1); });`;
    const skipped = checkTestFileIntegrity("fake.test.ts", skippedSample);
    expect(skipped.violations.map((v) => v.code)).toContain(
      "SKIPPED_OR_FOCUSED_TEST",
    );

    const emptySample = ["it", '("does nothing", () => {', "});"].join("");
    const empty = checkTestFileIntegrity("fake.test.ts", emptySample);
    expect(empty.violations.map((v) => v.code)).toContain("EMPTY_TEST_BODY");
    expect(empty.violations.map((v) => v.code)).toContain("ZERO_ASSERTIONS");

    const suppressions = checkSuppressionComments(
      "src/bad.ts",
      "// @ts-ignore\n// oxlint-disable-next-line no-explicit-any\nconst x = 1;",
    );
    expect(suppressions.map((v) => v.code)).toContain(
      "FORBIDDEN_TS_SUPPRESSION",
    );
    expect(suppressions.map((v) => v.code)).toContain(
      "UNREASONED_LINT_DISABLE",
    );

    const skipIfSample = `${["it", "skipIf"].join(".")}(true)("disabled", () => { expect(1).toBe(1); });`;
    expect(
      checkTestFileIntegrity("fake.test.ts", skipIfSample).violations.map(
        (v) => v.code,
      ),
    ).toContain("SKIPPED_OR_FOCUSED_TEST");

    const trailing = checkSuppressionComments(
      "src/bad2.ts",
      "const x = y as any; // oxlint-disable-line typescript/no-explicit-any --\n// @ts-expect-error\nconst z = 1;",
    );
    expect(trailing.map((v) => v.code)).toContain("UNREASONED_LINT_DISABLE");
    expect(trailing.map((v) => v.code)).toContain("FORBIDDEN_TS_SUPPRESSION");

    expect(
      checkSuppressionComments(
        "src/ok.ts",
        "// oxlint-disable-next-line typescript/no-non-null-assertion -- length verified above",
      ),
    ).toEqual([]);
  });
});
