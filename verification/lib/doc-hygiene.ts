import {
  existsSync,
  lstatSync,
  readdirSync,
  readFileSync,
  readlinkSync,
} from "node:fs";
import path from "node:path";
import type { IntegrityIssue } from "./integrity-checks";

const REPO_PATH_PREFIXES = [
  "src/",
  "verification/",
  "docs/maintainers/",
  ".agents/skills/",
  ".github/",
  "scripts/",
  "plugins/",
  "web/",
];

const DOC_PATH_EXEMPTIONS = new Set<string>([
  "src/routes/api/internal/health/invariants",
  "src/server/billing/spendLedger.ts",
  "web/content/docs/",
  "docs/maintainers/verification/QUALITY-DASHBOARD.md",
]);

/**
 * Verifies every entry in `.claude/skills/` is a symlink pointing to a valid
 * canonical skill directory in `.agents/skills/<name>` containing `SKILL.md`.
 */
export function verifyClaudeSkillSymlinks(
  rootDir: string,
): readonly IntegrityIssue[] {
  const issues: IntegrityIssue[] = [];
  const claudeSkillsDir = path.join(rootDir, ".claude/skills");
  if (!existsSync(claudeSkillsDir)) return issues;

  for (const entry of readdirSync(claudeSkillsDir)) {
    const full = path.join(claudeSkillsDir, entry);
    const stat = lstatSync(full);
    if (!stat.isSymbolicLink()) {
      issues.push({
        code: "CLAUDE_SKILL_NOT_SYMLINK",
        target: `.claude/skills/${entry}`,
        reason: `Skill "${entry}" in .claude/skills/ must be a symlink to ../../.agents/skills/${entry} (single canonical skill home).`,
      });
      continue;
    }
    const linkTarget = readlinkSync(full);
    const resolved = path.resolve(claudeSkillsDir, linkTarget);
    const expected = path.resolve(rootDir, ".agents/skills", entry);
    if (resolved !== expected || !existsSync(path.join(resolved, "SKILL.md"))) {
      issues.push({
        code: "CLAUDE_SKILL_BROKEN_SYMLINK",
        target: `.claude/skills/${entry}`,
        reason: `Symlink .claude/skills/${entry} -> ${linkTarget} does not resolve to a valid .agents/skills/${entry}/SKILL.md.`,
      });
    }
  }
  return issues;
}

function extractBacktickRepoPaths(markdown: string): readonly string[] {
  const paths = new Set<string>();
  const backtickPattern = /`([^`\n]+)`/g;
  for (const match of markdown.matchAll(backtickPattern)) {
    const raw = (match[1] ?? "").trim();
    if (!raw || raw.includes(" ") || raw.includes("*") || raw.includes("<")) {
      continue;
    }
    if (raw.includes("{") || raw.includes("$") || raw.includes("://")) {
      continue;
    }
    const clean = raw.replace(/:L?\d+(?:-L?\d+)?$/, "").replace(/#.*$/, "");
    if (
      REPO_PATH_PREFIXES.some((prefix) => clean.startsWith(prefix)) &&
      !DOC_PATH_EXEMPTIONS.has(clean)
    ) {
      paths.add(clean);
    }
  }
  return [...paths];
}

/**
 * Verifies concrete backticked repo paths referenced in `AGENTS.md`, nested
 * `AGENTS.md` files, and `docs/maintainers/adrs/*.md` exist on disk so stale
 * instructions cannot mislead agents.
 */
export function verifyDocReferencedPaths(
  rootDir: string,
): readonly IntegrityIssue[] {
  const issues: IntegrityIssue[] = [];
  const docFiles = [
    "AGENTS.md",
    "src/db/AGENTS.md",
    "src/server/billing/AGENTS.md",
    "src/server/workflows/AGENTS.md",
    "src/server/mcp/AGENTS.md",
    "src/server/features/AGENTS.md",
    "web/AGENTS.md",
  ];
  const adrDir = path.join(rootDir, "docs/maintainers/adrs");
  if (existsSync(adrDir)) {
    for (const f of readdirSync(adrDir)) {
      if (f.endsWith(".md")) docFiles.push(`docs/maintainers/adrs/${f}`);
    }
  }

  for (const relDoc of docFiles) {
    const absDoc = path.join(rootDir, relDoc);
    if (!existsSync(absDoc)) continue;
    const content = readFileSync(absDoc, "utf8");
    for (const refPath of extractBacktickRepoPaths(content)) {
      const target = path.join(rootDir, refPath);
      if (!existsSync(target)) {
        issues.push({
          code: "STALE_DOC_PATH",
          target: relDoc,
          reason: `Referenced path "${refPath}" does not exist on disk.`,
        });
      }
    }
  }
  return issues;
}
