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

  it("passes live integrity verification across AGENTS.md, registries, tests, oxlint, CI, CODEOWNERS, and mutation baselines", () => {
    const result = verifyIntegrity(root);
    expect(result.violations).toEqual([]);
    expect(result.ok).toBe(true);
    expect(result.metrics.agentsOriginalPreserved).toBe(true);
    expect(result.metrics.agentsMandatorySectionPresent).toBe(true);
  });

  it("detects any modification or deletion of pre-existing AGENTS.md instructions", () => {
    const baseline = integrityBaselineSchema.parse(
      JSON.parse(
        readFileSync(
          path.join(root, "verification/integrity-baseline.json"),
          "utf8",
        ),
      ) as unknown,
    );
    const liveAgents = readFileSync(path.join(root, "AGENTS.md"));

    // Tamper 1 byte inside pre-existing content
    const mutatedOriginal = Buffer.from(liveAgents);
    mutatedOriginal[10] = mutatedOriginal[10] === 65 ? 66 : 65;
    const origResult = verifyAgentsMdPreservation(mutatedOriginal, baseline);
    expect(origResult.originalPreserved).toBe(false);
    expect(
      origResult.violations.some((v) => v.code === "AGENTS_ORIGINAL_MODIFIED"),
    ).toBe(true);

    // Strip the appended mandatory verification section
    const strippedAppended = liveAgents.subarray(
      0,
      baseline.originalAgentsMd.byteLength,
    );
    const sectionResult = verifyAgentsMdPreservation(
      strippedAppended,
      baseline,
    );
    expect(sectionResult.originalPreserved).toBe(true);
    expect(sectionResult.sectionPresent).toBe(false);
    expect(
      sectionResult.violations.some(
        (v) => v.code === "AGENTS_VERIFICATION_SECTION_MISSING",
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

    // Extended skip variants (skipIf, xit) are caught
    const skipIfSample = `${["it", "skipIf"].join(".")}(true)("disabled", () => { expect(1).toBe(1); });`;
    expect(
      checkTestFileIntegrity("fake.test.ts", skipIfSample).violations.map(
        (v) => v.code,
      ),
    ).toContain("SKIPPED_OR_FOCUSED_TEST");

    // Trailing inline disable, empty `--`, and @ts-expect-error are caught
    const trailing = checkSuppressionComments(
      "src/bad2.ts",
      "const x = y as any; // oxlint-disable-line typescript/no-explicit-any --\n// @ts-expect-error\nconst z = 1;",
    );
    expect(trailing.map((v) => v.code)).toContain("UNREASONED_LINT_DISABLE");
    expect(trailing.map((v) => v.code)).toContain("FORBIDDEN_TS_SUPPRESSION");

    // Reasoned disable comment with `--` passes
    expect(
      checkSuppressionComments(
        "src/ok.ts",
        "// oxlint-disable-next-line typescript/no-non-null-assertion -- length verified above",
      ),
    ).toEqual([]);
  });
});
