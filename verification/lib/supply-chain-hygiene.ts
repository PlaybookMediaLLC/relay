import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import type { IntegrityIssue } from "./integrity-checks";

const USES_REF_RE = /^\s*(?:-\s*)?uses:\s*["']?([^"'\s#]+)["']?/;
const FULL_SHA_RE = /^[0-9a-f]{40}$/;
const TEMP_EXPIRY_RE = /TEMPORARY\s*\(remove after (\d{4}-\d{2}-\d{2})\)/i;

/**
 * Verifies every external GitHub Action referenced in `.github/workflows/*.yml`
 * is pinned to a full 40-character commit SHA (blocking mutable `@v*` / `@main` tags).
 */
export function verifyPinnedWorkflowActions(
  rootDir: string,
): readonly IntegrityIssue[] {
  const workflowDir = path.join(rootDir, ".github/workflows");
  if (!existsSync(workflowDir)) return [];

  const issues: IntegrityIssue[] = [];
  for (const entry of readdirSync(workflowDir)) {
    if (!entry.endsWith(".yml") && !entry.endsWith(".yaml")) continue;
    const rel = `.github/workflows/${entry}`;
    const lines = readFileSync(path.join(workflowDir, entry), "utf8").split(
      "\n",
    );
    for (const [idx, line] of lines.entries()) {
      const match = USES_REF_RE.exec(line);
      if (!match?.[1]) continue;
      const spec = match[1];
      // Local composite/reusable workflow paths and docker:// digests are exempt
      if (spec.startsWith("./") || spec.startsWith("docker://")) continue;
      const atIdx = spec.lastIndexOf("@");
      const ref = atIdx >= 0 ? spec.slice(atIdx + 1) : "";
      if (!FULL_SHA_RE.test(ref)) {
        issues.push({
          code: "UNPINNED_WORKFLOW_ACTION",
          target: `${rel}:${idx + 1}`,
          reason: `GitHub Action "${spec}" must be pinned to a full 40-char commit SHA instead of a mutable tag/branch.`,
        });
      }
    }
  }
  return issues;
}

/**
 * Verifies that no expired `# TEMPORARY (remove after YYYY-MM-DD)` supply-chain
 * exclusions linger in `pnpm-workspace.yaml` or `web/pnpm-workspace.yaml`.
 */
export function verifyNoExpiredWorkspaceExclusions(
  rootDir: string,
  todayIso = new Date().toISOString().slice(0, 10),
): readonly IntegrityIssue[] {
  const issues: IntegrityIssue[] = [];
  for (const rel of ["pnpm-workspace.yaml", "web/pnpm-workspace.yaml"]) {
    const abs = path.join(rootDir, rel);
    if (!existsSync(abs)) continue;
    const lines = readFileSync(abs, "utf8").split("\n");
    for (const [idx, line] of lines.entries()) {
      const match = TEMP_EXPIRY_RE.exec(line);
      const expiryDate = match?.[1];
      if (!expiryDate) continue;
      if (expiryDate < todayIso) {
        issues.push({
          code: "EXPIRED_WORKSPACE_EXCLUSION",
          target: `${rel}:${idx + 1}`,
          reason: `Temporary minimumReleaseAgeExclude expired on ${expiryDate} (today=${todayIso}). Purge it and re-verify pnpm install --frozen-lockfile.`,
        });
      }
    }
  }
  return issues;
}
