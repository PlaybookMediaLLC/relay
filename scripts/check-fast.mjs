#!/usr/bin/env node
/**
 * Fast inner-loop check for coding agents and local iteration (<15s target).
 * Runs changed-files oxlint, AST architecture check, migration check (if DB
 * touched), and affected Vitest suites in parallel. Keep `pnpm ci:check &&
 * pnpm test` as the full pre-push gate.
 */
import { execFileSync, spawn } from "node:child_process";
import { existsSync } from "node:fs";

function getChangedFiles() {
  const files = new Set();
  for (const args of [
    ["diff", "--name-only", "HEAD"],
    ["diff", "--name-only", "--cached"],
    ["ls-files", "--others", "--exclude-standard"],
  ]) {
    try {
      const out = execFileSync("git", args, { encoding: "utf8" });
      for (const line of out.split("\n")) {
        const trimmed = line.trim();
        if (trimmed && existsSync(trimmed)) files.add(trimmed);
      }
    } catch {
      // Ignore git diff failures outside a git repo.
    }
  }
  return [...files];
}

function runCommand(label, cmd, args) {
  const start = Date.now();
  return new Promise((resolve) => {
    const child = spawn(cmd, args, { stdio: "pipe", env: process.env });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (d) => (stdout += d.toString()));
    child.stderr.on("data", (d) => (stderr += d.toString()));
    child.on("close", (code) => {
      resolve({
        label,
        ok: code === 0,
        ms: Date.now() - start,
        output: (stdout + "\n" + stderr).trim(),
      });
    });
  });
}

const changed = getChangedFiles();
const changedTs = changed.filter(
  (f) =>
    (f.endsWith(".ts") || f.endsWith(".tsx")) &&
    !f.startsWith("web/") &&
    !f.startsWith("scripts/") &&
    !f.startsWith("vendor/"),
);
const dbTouched = changed.some(
  (f) => f.startsWith("src/db/") || f.startsWith("drizzle/"),
);

const tasks = [runCommand("verify:arch", "pnpm", ["verify:arch"])];

if (changedTs.length > 0) {
  tasks.push(
    runCommand("oxlint (changed)", "pnpm", [
      "exec",
      "oxlint",
      "--type-aware",
      ...changedTs,
    ]),
  );
  tasks.push(
    runCommand("vitest (related)", "pnpm", [
      "exec",
      "vitest",
      "related",
      "--run",
      "--passWithNoTests",
      ...changedTs.slice(0, 20),
    ]),
  );
}
if (dbTouched) {
  tasks.push(runCommand("verify:migrations", "pnpm", ["verify:migrations"]));
}

const t0 = Date.now();
const results = await Promise.all(tasks);
let failed = false;
for (const r of results) {
  const icon = r.ok ? "PASS" : "FAIL";
  console.log(`[${icon}] ${r.label} (${(r.ms / 1000).toFixed(1)}s)`);
  if (!r.ok) {
    failed = true;
    console.error(r.output);
  }
}
console.log(
  `check:fast completed in ${((Date.now() - t0) / 1000).toFixed(1)}s.`,
);
process.exit(failed ? 1 : 0);
