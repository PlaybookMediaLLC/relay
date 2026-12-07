import { cpSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  discoverCriticalFiles,
  validateRegistries,
} from "../validate-registry";

describe("Golden path & invariant registry validation (ADR-004)", () => {
  it("validates the live repository registries with zero errors and zero unregistered critical files", () => {
    const result = validateRegistries(process.cwd());
    expect(result.errors).toEqual([]);
    expect(result.ok).toBe(true);
    expect(result.stats.goldenPaths).toBeGreaterThanOrEqual(14);
    expect(result.stats.invariants).toBeGreaterThanOrEqual(16);
    expect(result.stats.unregisteredCriticalFiles).toEqual([]);
    expect(discoverCriticalFiles(process.cwd()).length).toBeGreaterThan(100);
  });

  it("detects an unregistered critical serverFunction added to the repository", () => {
    const tempRoot = mkdtempSync(path.join(tmpdir(), "relay-reg-test-"));
    try {
      // Copy lightweight structure required by validateRegistries
      cpSync(
        path.join(process.cwd(), "verification"),
        path.join(tempRoot, "verification"),
        { recursive: true },
      );
      cpSync(
        path.join(process.cwd(), "docs/maintainers/adrs"),
        path.join(tempRoot, "docs/maintainers/adrs"),
        { recursive: true },
      );

      // Inject an unregistered critical server function
      const sfDir = path.join(tempRoot, "src/serverFunctions");
      cpSync(path.join(process.cwd(), "src/serverFunctions"), sfDir, {
        recursive: true,
      });
      writeFileSync(
        path.join(sfDir, "unregisteredCriticalFeature.ts"),
        "export const hack = () => 'unregistered';\n",
        "utf8",
      );

      const result = validateRegistries(tempRoot);
      expect(result.ok).toBe(false);
      expect(result.stats.unregisteredCriticalFiles).toContain(
        "src/serverFunctions/unregisteredCriticalFeature.ts",
      );
      expect(
        result.errors.some((e) => e.includes("unregisteredCriticalFeature.ts")),
      ).toBe(true);
    } finally {
      rmSync(tempRoot, { recursive: true, force: true });
    }
  });
});
