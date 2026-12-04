/**
 * Manage the pinned Playbook Elmo Git submodule (`vendor/elmo`) and its two-hop
 * upstream sync workflow:
 *
 *   elmohq/elmo (upstream/main)
 *     -> reviewed fork PR (`make elmo-pull-upstream`)
 *   PlaybookMediaLLC/elmo (origin/main)
 *     -> reviewed Relay gitlink PR (`make elmo-pull`)
 *   PlaybookMediaLLC/relay (`vendor/elmo`, mode 160000)
 *
 * See docs/maintainers/ELMO-EVIDENCE-INTEGRATION.md and M20 (#294, #299).
 */

import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import process from "node:process";

const DEFAULTS = {
  submodulePath: "vendor/elmo",
  forkUrl: "https://github.com/PlaybookMediaLLC/elmo.git",
  forkBranch: "main",
  upstreamUrl: "https://github.com/elmohq/elmo.git",
  upstreamBranch: "main",
  upstreamRemote: "upstream",
};

const RISK_CATEGORIES = [
  {
    label: "Database schema / migrations",
    test: (file) => /(^|\/)(drizzle|migrations)(\/|$)|schema\.ts$/u.test(file),
  },
  {
    label: "Dependencies / lockfiles",
    test: (file) =>
      /(^|\/)(package\.json|pnpm-lock\.yaml|pnpm-workspace\.yaml)$/u.test(file),
  },
  {
    label: "REST API routes",
    test: (file) => /(^|\/)routes\/api\//u.test(file),
  },
  {
    label: "AI collection providers",
    test: (file) => /(^|\/)providers\//u.test(file),
  },
  {
    label: "Docker / deployment config",
    test: (file) => /(^|\/)(docker|Dockerfile|compose\.ya?ml)/iu.test(file),
  },
  {
    label: "License / legal notices",
    test: (file) => /(^|\/)(LICENSE|NOTICE|COPYING)/iu.test(file),
  },
];

const RELAY_IMPORT_SCAN_DIRS = [
  "src",
  "web/src",
  "web/scripts",
  "trigger",
  "deploy",
  "drizzle",
];
const RELAY_IMPORT_SCAN_FLAT_DIRS = [".", "web"];
const SKIPPED_DIR_NAMES = new Set([
  "node_modules",
  "dist",
  ".output",
  ".source",
  ".tanstack",
  ".alchemy",
  ".git",
]);
const SOURCE_FILE_EXTENSIONS = new Set([
  ".ts",
  ".tsx",
  ".js",
  ".jsx",
  ".mjs",
  ".cjs",
]);

function validateBranchName(name, label) {
  if (
    !name ||
    name.startsWith("-") ||
    name.startsWith("/") ||
    name.endsWith("/") ||
    name.endsWith(".") ||
    name.endsWith(".lock") ||
    name.includes("..") ||
    name.includes("//") ||
    name.includes("@{") ||
    !/^[A-Za-z0-9][A-Za-z0-9._/-]*$/u.test(name)
  ) {
    throw new Error(`Invalid ${label}: "${name}".`);
  }
}

function validateRemoteName(name, label) {
  if (
    !name ||
    name === "origin" ||
    !/^[A-Za-z0-9][A-Za-z0-9._-]*$/u.test(name)
  ) {
    throw new Error(`Invalid ${label}: "${name}".`);
  }
}

function validateGitUrl(url, label) {
  if (
    !url ||
    url.startsWith("-") ||
    /\s|[\u0000-\u001f\u007f]/u.test(url) ||
    /^(?:ext|fd)::/iu.test(url)
  ) {
    throw new Error(`Invalid or unsafe ${label}: "${url}".`);
  }
  const allowed = /^(?:https?:\/\/|ssh:\/\/|git@|file:\/\/|\/)/u.test(url);
  if (!allowed) {
    throw new Error(`Unsupported ${label} protocol: "${url}".`);
  }
}

function validateSubmodulePath(submodulePath, root) {
  if (
    !submodulePath ||
    submodulePath.startsWith("-") ||
    submodulePath.includes("\\") ||
    path.isAbsolute(submodulePath) ||
    submodulePath
      .split("/")
      .some((segment) => segment === "" || segment === "." || segment === "..")
  ) {
    throw new Error(`Invalid ELMO_SUBMODULE_PATH: "${submodulePath}".`);
  }
  const resolvedRoot = path.resolve(root);
  const resolvedTarget = path.resolve(resolvedRoot, submodulePath);
  if (!resolvedTarget.startsWith(`${resolvedRoot}${path.sep}`)) {
    throw new Error(
      `ELMO_SUBMODULE_PATH "${submodulePath}" must stay inside repository root.`,
    );
  }
}

function readConfig(root, env = process.env) {
  const config = {
    submodulePath: env.ELMO_SUBMODULE_PATH || DEFAULTS.submodulePath,
    forkUrl: env.ELMO_FORK_URL || DEFAULTS.forkUrl,
    forkBranch: env.ELMO_FORK_BRANCH || DEFAULTS.forkBranch,
    upstreamUrl: env.ELMO_UPSTREAM_URL || DEFAULTS.upstreamUrl,
    upstreamBranch: env.ELMO_UPSTREAM_BRANCH || DEFAULTS.upstreamBranch,
    upstreamRemote: env.ELMO_UPSTREAM_REMOTE || DEFAULTS.upstreamRemote,
    syncBranch: env.ELMO_SYNC_BRANCH || "",
  };

  validateSubmodulePath(config.submodulePath, root);
  validateGitUrl(config.forkUrl, "ELMO_FORK_URL");
  validateBranchName(config.forkBranch, "ELMO_FORK_BRANCH");
  validateGitUrl(config.upstreamUrl, "ELMO_UPSTREAM_URL");
  validateBranchName(config.upstreamBranch, "ELMO_UPSTREAM_BRANCH");
  validateRemoteName(config.upstreamRemote, "ELMO_UPSTREAM_REMOTE");
  if (config.syncBranch) {
    validateBranchName(config.syncBranch, "ELMO_SYNC_BRANCH");
  }
  return config;
}

function readErrorStream(error, field) {
  if (error && typeof error === "object" && field in error) {
    return String(error[field]).trim();
  }
  return "";
}

function runGit(cwd, args, options = {}) {
  const { allowFailure = false } = options;
  try {
    return {
      ok: true,
      stdout: execFileSync("git", args, {
        cwd,
        encoding: "utf8",
        stdio: ["ignore", "pipe", "pipe"],
      }).trim(),
      stderr: "",
    };
  } catch (error) {
    const stdout = readErrorStream(error, "stdout");
    const stderr = readErrorStream(error, "stderr");
    if (!allowFailure) {
      const detail =
        stderr || (error instanceof Error ? error.message : String(error));
      throw new Error(`git ${args.join(" ")} failed in ${cwd}: ${detail}`, {
        cause: error,
      });
    }
    return { ok: false, stdout, stderr };
  }
}

function repoRoot(cwd) {
  return runGit(cwd, ["rev-parse", "--show-toplevel"]).stdout;
}

function normalizeGitUrl(url) {
  return url.trim().replace(/\/+$/u, "");
}

function normalizeRepoIdentity(url) {
  const trimmed = normalizeGitUrl(url);
  const ghMatch =
    /^(?:https?:\/\/|ssh:\/\/git@|git@)github\.com[:/]([^/]+\/[^/.]+?)(?:\.git)?$/iu.exec(
      trimmed,
    );
  if (ghMatch) {
    return `github.com/${ghMatch[1].toLowerCase()}`;
  }
  return trimmed;
}

function githubCompareUrl(repoUrl, oldSha, newSha) {
  const match = /github\.com[:/]([^/]+\/[^/.]+?)(?:\.git)?$/u.exec(repoUrl);
  if (!match) return null;
  return `https://github.com/${match[1]}/compare/${oldSha}...${newSha}`;
}

function readGitlinkEntry(root, submodulePath) {
  const res = runGit(root, ["ls-files", "--stage", "--", submodulePath]);
  if (!res.stdout) return null;
  const lines = res.stdout.split("\n").filter(Boolean);
  if (lines.length !== 1) {
    return {
      mode: "multiple",
      sha: null,
      path: null,
      entries: lines.length,
    };
  }
  const match = /^(\d{6})\s+([0-9a-f]{40})\s+\d+\t(.+)$/u.exec(lines[0]);
  if (!match) return null;
  return {
    mode: match[1],
    sha: match[2],
    path: match[3],
    entries: 1,
  };
}

function readPinnedSha(root, submodulePath) {
  const headEntry = runGit(root, ["ls-tree", "HEAD", "--", submodulePath], {
    allowFailure: true,
  });
  if (headEntry.ok && headEntry.stdout) {
    const match = /^160000\s+commit\s+([0-9a-f]{40})\t(.+)$/u.exec(
      headEntry.stdout,
    );
    if (match && match[2] === submodulePath) return match[1];
  }
  const staged = readGitlinkEntry(root, submodulePath);
  if (staged && staged.mode === "160000" && staged.path === submodulePath) {
    return staged.sha;
  }
  return null;
}

function isSubmoduleInitialized(submoduleDir) {
  return existsSync(path.join(submoduleDir, ".git"));
}

function requireInitializedSubmodule(root, config) {
  const submoduleDir = path.join(root, config.submodulePath);
  if (!isSubmoduleInitialized(submoduleDir)) {
    throw new Error(
      `${config.submodulePath} is not initialized. Run "make elmo-init" first.`,
    );
  }
  return submoduleDir;
}

function ensureCleanSubmodule(submoduleDir, submodulePath) {
  const gitDir = runGit(submoduleDir, ["rev-parse", "--git-dir"]).stdout;
  const resolvedGitDir = path.resolve(submoduleDir, gitDir);
  for (const marker of ["MERGE_HEAD", "rebase-merge", "rebase-apply"]) {
    if (existsSync(path.join(resolvedGitDir, marker))) {
      throw new Error(
        `${submodulePath} has an in-progress git operation (${marker}). Finish or abort it before syncing.`,
      );
    }
  }
  const status = runGit(submoduleDir, ["status", "--porcelain"]).stdout;
  if (status) {
    throw new Error(
      `${submodulePath} has uncommitted changes. Commit, stash, or discard them before syncing:\n${status}`,
    );
  }
}

function assertOriginMatchesFork(submoduleDir, config) {
  const originUrl = runGit(submoduleDir, ["remote", "get-url", "origin"], {
    allowFailure: true,
  });
  if (!originUrl.ok) {
    throw new Error(
      `${config.submodulePath} is missing its "origin" remote (expected ${config.forkUrl}).`,
    );
  }
  if (
    normalizeRepoIdentity(originUrl.stdout) !==
    normalizeRepoIdentity(config.forkUrl)
  ) {
    throw new Error(
      `${config.submodulePath} origin remote is "${originUrl.stdout}", expected "${config.forkUrl}". Run "make elmo-init" to resync submodule remotes.`,
    );
  }
  if (
    normalizeRepoIdentity(config.forkUrl) ===
    normalizeRepoIdentity(config.upstreamUrl)
  ) {
    throw new Error(
      `ELMO_FORK_URL and ELMO_UPSTREAM_URL must refer to distinct repositories (two-hop sync invariant).`,
    );
  }
}

function ensureUpstreamRemote(submoduleDir, remoteName, upstreamUrl) {
  const existing = runGit(submoduleDir, ["remote", "get-url", remoteName], {
    allowFailure: true,
  });
  if (!existing.ok) {
    runGit(submoduleDir, ["remote", "add", "--", remoteName, upstreamUrl]);
    return "added";
  }
  if (
    normalizeRepoIdentity(existing.stdout) !==
    normalizeRepoIdentity(upstreamUrl)
  ) {
    runGit(submoduleDir, ["remote", "set-url", "--", remoteName, upstreamUrl]);
    return "updated";
  }
  return "unchanged";
}

function classifyChangedFiles(files) {
  const hits = [];
  for (const category of RISK_CATEGORIES) {
    const matched = files.filter((file) => category.test(file));
    if (matched.length > 0) {
      hits.push({ label: category.label, files: matched });
    }
  }
  return hits;
}

function formatDiffSummary(submoduleDir, params) {
  const {
    logBase,
    logHead,
    diffBase = logBase,
    diffHead = logHead,
    compareBase = logBase,
    compareHead = logHead,
    repoUrl,
  } = params;

  const lines = [];
  lines.push(`Range:   ${logBase.slice(0, 12)} -> ${logHead.slice(0, 12)}`);
  const compare = githubCompareUrl(repoUrl, compareBase, compareHead);
  if (compare) {
    lines.push(`Compare: ${compare}`);
  }

  const log = runGit(submoduleDir, [
    "log",
    "--oneline",
    "--no-decorate",
    `${logBase}..${logHead}`,
  ]).stdout;
  const commits = log ? log.split("\n").filter(Boolean) : [];
  lines.push(`Commits: ${commits.length}`);
  for (const commit of commits.slice(0, 25)) {
    lines.push(`  - ${commit}`);
  }
  if (commits.length > 25) {
    lines.push(`  ... (${commits.length - 25} more commits)`);
  }

  const diffFilesRaw = runGit(submoduleDir, [
    "diff",
    "--name-only",
    diffBase,
    diffHead,
  ]).stdout;
  const diffFiles = diffFilesRaw
    ? diffFilesRaw.split("\n").filter(Boolean)
    : [];
  const riskHits = classifyChangedFiles(diffFiles);
  if (riskHits.length > 0) {
    lines.push("High-risk areas touched:");
    for (const hit of riskHits) {
      const sample = hit.files.slice(0, 5).join(", ");
      const suffix =
        hit.files.length > 5 ? ` (+${hit.files.length - 5} more)` : "";
      lines.push(`  - ${hit.label}: ${sample}${suffix}`);
    }
  } else {
    lines.push("High-risk areas touched: none detected");
  }

  return lines.join("\n");
}

function scanRelayImportsForSubmodule(root, submodulePath) {
  const escaped = submodulePath.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&");
  const importPattern = new RegExp(
    `(?:(?:from|import)\\s+["']|(?:import|require)\\s*\\(\\s*["'])[^"']*${escaped}(?:["'/])`,
    "u",
  );
  const violations = [];

  function checkFile(fullPath) {
    const content = readFileSync(fullPath, "utf8");
    if (importPattern.test(content)) {
      violations.push(path.relative(root, fullPath));
    }
  }

  function walk(dir, recursive) {
    if (!existsSync(dir)) return;
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (entry.isSymbolicLink()) continue;
      if (entry.isDirectory()) {
        if (!recursive || SKIPPED_DIR_NAMES.has(entry.name)) continue;
        walk(path.join(dir, entry.name), true);
      } else if (
        entry.isFile() &&
        SOURCE_FILE_EXTENSIONS.has(path.extname(entry.name))
      ) {
        checkFile(path.join(dir, entry.name));
      }
    }
  }

  for (const scanDir of RELAY_IMPORT_SCAN_DIRS) {
    walk(path.join(root, scanDir), true);
  }
  for (const flatDir of RELAY_IMPORT_SCAN_FLAT_DIRS) {
    walk(path.join(root, flatDir), false);
  }
  return violations;
}

function initSubmodule(root, config) {
  const submoduleDir = path.join(root, config.submodulePath);
  runGit(root, ["submodule", "sync", "--", config.submodulePath]);
  runGit(root, [
    "submodule",
    "update",
    "--init",
    "--recursive",
    "--",
    config.submodulePath,
  ]);
  const remoteAction = ensureUpstreamRemote(
    submoduleDir,
    config.upstreamRemote,
    config.upstreamUrl,
  );
  const headSha = runGit(submoduleDir, ["rev-parse", "HEAD"]).stdout;
  return [
    `Initialized ${config.submodulePath} at ${headSha}.`,
    `Remote "${config.upstreamRemote}" (${config.upstreamUrl}): ${remoteAction}.`,
  ].join("\n");
}

function statusSubmodule(root, config, options = {}) {
  const { fetch = false } = options;
  const submoduleDir = path.join(root, config.submodulePath);
  const pinnedSha = readPinnedSha(root, config.submodulePath);

  if (!isSubmoduleInitialized(submoduleDir)) {
    return [
      `Submodule: ${config.submodulePath}`,
      `Pinned:    ${pinnedSha ?? "missing"}`,
      `Checkout:  not initialized (run "make elmo-init")`,
    ].join("\n");
  }

  if (fetch) {
    assertOriginMatchesFork(submoduleDir, config);
    ensureUpstreamRemote(
      submoduleDir,
      config.upstreamRemote,
      config.upstreamUrl,
    );
    runGit(submoduleDir, [
      "fetch",
      "--no-tags",
      "--",
      "origin",
      config.forkBranch,
    ]);
    runGit(submoduleDir, [
      "fetch",
      "--no-tags",
      "--",
      config.upstreamRemote,
      config.upstreamBranch,
    ]);
  }

  const headSha = runGit(submoduleDir, ["rev-parse", "HEAD"]).stdout;
  const branch = runGit(submoduleDir, [
    "rev-parse",
    "--abbrev-ref",
    "HEAD",
  ]).stdout;
  const dirty = Boolean(runGit(submoduleDir, ["status", "--porcelain"]).stdout);

  const lines = [
    `Submodule: ${config.submodulePath}`,
    `Pinned:    ${pinnedSha ?? "missing"}`,
    `Checkout:  ${headSha} (${branch})${dirty ? " [dirty]" : ""}`,
  ];

  const forkRef = `refs/remotes/origin/${config.forkBranch}`;
  const forkShaRes = runGit(submoduleDir, ["rev-parse", "--verify", forkRef], {
    allowFailure: true,
  });
  if (forkShaRes.ok) {
    const forkBehind = Number(
      runGit(submoduleDir, ["rev-list", "--count", `${headSha}..${forkRef}`])
        .stdout,
    );
    lines.push(
      `Fork:      origin/${config.forkBranch} @ ${forkShaRes.stdout.slice(0, 12)} (${forkBehind} commit(s) ahead of checkout)`,
    );
  }

  const upstreamRef = `refs/remotes/${config.upstreamRemote}/${config.upstreamBranch}`;
  const upstreamShaRes = runGit(
    submoduleDir,
    ["rev-parse", "--verify", upstreamRef],
    { allowFailure: true },
  );
  if (upstreamShaRes.ok && forkShaRes.ok) {
    const upstreamAheadOfFork = Number(
      runGit(submoduleDir, [
        "rev-list",
        "--count",
        `${forkRef}..${upstreamRef}`,
      ]).stdout,
    );
    lines.push(
      `Upstream:  ${config.upstreamRemote}/${config.upstreamBranch} @ ${upstreamShaRes.stdout.slice(0, 12)} (${upstreamAheadOfFork} commit(s) ahead of fork)`,
    );
  }

  return lines.join("\n");
}

function diffSubmodule(root, config) {
  const submoduleDir = requireInitializedSubmodule(root, config);
  const pinnedSha = readPinnedSha(root, config.submodulePath);
  if (!pinnedSha) {
    throw new Error(
      `No 160000 gitlink found for ${config.submodulePath} in Relay.`,
    );
  }
  const headSha = runGit(submoduleDir, ["rev-parse", "HEAD"]).stdout;
  if (pinnedSha === headSha) {
    return `${config.submodulePath} matches pinned SHA ${pinnedSha.slice(0, 12)}.`;
  }
  return formatDiffSummary(submoduleDir, {
    logBase: pinnedSha,
    logHead: headSha,
    repoUrl: config.forkUrl,
  });
}

/**
 * Hop 2: Pull latest commit from PlaybookMediaLLC/elmo@main into vendor/elmo.
 * Never auto-commits or auto-pushes Relay.
 */
function pullForkSubmodule(root, config) {
  const submoduleDir = requireInitializedSubmodule(root, config);
  ensureCleanSubmodule(submoduleDir, config.submodulePath);
  assertOriginMatchesFork(submoduleDir, config);

  const pinnedSha = readPinnedSha(root, config.submodulePath);
  const headSha = runGit(submoduleDir, ["rev-parse", "HEAD"]).stdout;
  runGit(submoduleDir, [
    "fetch",
    "--no-tags",
    "--",
    "origin",
    config.forkBranch,
  ]);
  const targetSha = runGit(submoduleDir, ["rev-parse", "FETCH_HEAD"]).stdout;

  if (headSha === targetSha) {
    const lines = [
      `${config.submodulePath} is already up to date with origin/${config.forkBranch} (${targetSha.slice(0, 12)}).`,
    ];
    if (pinnedSha && pinnedSha !== targetSha) {
      lines.push(
        `Relay gitlink still points to ${pinnedSha.slice(0, 12)}; run "make elmo-diff" to inspect pending changes.`,
      );
    }
    return lines.join("\n");
  }

  runGit(submoduleDir, ["checkout", "--detach", targetSha]);

  const compareBase = pinnedSha ?? headSha;
  const summary = formatDiffSummary(submoduleDir, {
    logBase: compareBase,
    logHead: targetSha,
    repoUrl: config.forkUrl,
  });
  return [
    `Updated ${config.submodulePath} to origin/${config.forkBranch} (${targetSha.slice(0, 12)}).`,
    "",
    summary,
    "",
    "Next steps (human review required before merging):",
    "  1. Review the diff above (migrations, API contracts, providers, license).",
    "  2. Run `make elmo-verify` and Relay CI checks.",
    `  3. Commit the updated gitlink on a Relay PR branch: git add ${config.submodulePath} && git commit`,
  ].join("\n");
}

/**
 * Hop 1: Fetch elmohq/elmo@main and merge into a dated review branch inside
 * vendor/elmo off PlaybookMediaLLC/elmo@main. Never force-resets main.
 */
function pullUpstreamIntoSubmodule(root, config) {
  const submoduleDir = requireInitializedSubmodule(root, config);
  ensureCleanSubmodule(submoduleDir, config.submodulePath);
  assertOriginMatchesFork(submoduleDir, config);
  ensureUpstreamRemote(submoduleDir, config.upstreamRemote, config.upstreamUrl);

  runGit(submoduleDir, [
    "fetch",
    "--no-tags",
    "--",
    "origin",
    config.forkBranch,
  ]);
  runGit(submoduleDir, [
    "fetch",
    "--no-tags",
    "--",
    config.upstreamRemote,
    config.upstreamBranch,
  ]);

  const forkRef = `origin/${config.forkBranch}`;
  const upstreamRef = `${config.upstreamRemote}/${config.upstreamBranch}`;
  const forkSha = runGit(submoduleDir, ["rev-parse", forkRef]).stdout;
  const upstreamSha = runGit(submoduleDir, ["rev-parse", upstreamRef]).stdout;

  const aheadCount = Number(
    runGit(submoduleDir, ["rev-list", "--count", `${forkSha}..${upstreamSha}`])
      .stdout,
  );
  if (aheadCount === 0) {
    return `Playbook fork (${forkRef} @ ${forkSha.slice(0, 12)}) already contains all commits from ${upstreamRef}.`;
  }

  const dateStamp = new Date().toISOString().slice(0, 10);
  const syncBranch = config.syncBranch || `sync/upstream-${dateStamp}`;

  const existingBranch = runGit(
    submoduleDir,
    ["rev-parse", "--verify", `refs/heads/${syncBranch}`],
    { allowFailure: true },
  );
  if (existingBranch.ok) {
    throw new Error(
      `Branch "${syncBranch}" already exists in ${config.submodulePath}. Finish or delete it, or pass ELMO_SYNC_BRANCH=<name>.`,
    );
  }

  runGit(submoduleDir, ["checkout", "-b", syncBranch, forkSha]);

  const mergeRes = runGit(
    submoduleDir,
    ["merge", "--no-ff", "--no-edit", upstreamSha],
    { allowFailure: true },
  );
  if (!mergeRes.ok) {
    const conflicts = runGit(
      submoduleDir,
      ["diff", "--name-only", "--diff-filter=U"],
      { allowFailure: true },
    ).stdout;
    const conflictList = conflicts
      ? conflicts
          .split("\n")
          .filter(Boolean)
          .map((file) => `  - ${file}`)
          .join("\n")
      : "  (inspect `git status` inside the submodule)";
    throw new Error(
      [
        `Merge conflicts while syncing ${upstreamRef} into ${syncBranch} inside ${config.submodulePath}:`,
        conflictList,
        "",
        "Resolve conflicts manually inside the submodule (never force-reset Playbook main):",
        `  cd ${config.submodulePath}`,
        "  # resolve conflicts, run Elmo tests, then commit:",
        "  git commit",
        `  git push -u origin ${syncBranch}`,
        "  # open a PR on PlaybookMediaLLC/elmo, merge after review, then run `make elmo-pull` in Relay.",
      ].join("\n"),
    );
  }

  const mergedSha = runGit(submoduleDir, ["rev-parse", "HEAD"]).stdout;
  const mergeBaseRes = runGit(
    submoduleDir,
    ["merge-base", forkSha, upstreamSha],
    { allowFailure: true },
  );
  const compareBase = mergeBaseRes.ok ? mergeBaseRes.stdout : forkSha;
  const summary = formatDiffSummary(submoduleDir, {
    logBase: forkSha,
    logHead: upstreamSha,
    diffBase: forkSha,
    diffHead: mergedSha,
    compareBase,
    compareHead: upstreamSha,
    repoUrl: config.upstreamUrl,
  });
  return [
    `Merged ${aheadCount} upstream commit(s) from ${upstreamRef} onto branch "${syncBranch}" in ${config.submodulePath}.`,
    "",
    summary,
    "",
    "Next steps (two-hop review required — do not pin Relay to an unmerged local commit):",
    `  1. Review and test ${config.submodulePath} on branch "${syncBranch}".`,
    "  2. Push the fork sync branch and open a PR on PlaybookMediaLLC/elmo:",
    `       git -C ${config.submodulePath} push -u origin ${syncBranch}`,
    `  3. After the PlaybookMediaLLC/elmo PR is merged to ${config.forkBranch}, update Relay's pinned gitlink:`,
    "       make elmo-pull",
  ].join("\n");
}

function verifySubmodule(root, config) {
  const errors = [];
  const gitmodulesPath = path.join(root, ".gitmodules");

  if (!existsSync(gitmodulesPath)) {
    errors.push("Missing .gitmodules at repository root.");
  } else {
    const subKey = `submodule.${config.submodulePath}`;
    const expectedFields = [
      { key: "path", expected: config.submodulePath, normalize: (v) => v },
      { key: "url", expected: config.forkUrl, normalize: normalizeGitUrl },
      { key: "branch", expected: config.forkBranch, normalize: (v) => v },
    ];
    for (const field of expectedFields) {
      const actual = runGit(
        root,
        ["config", "--file", ".gitmodules", "--get", `${subKey}.${field.key}`],
        { allowFailure: true },
      ).stdout;
      if (field.normalize(actual) !== field.normalize(field.expected)) {
        errors.push(
          `.gitmodules ${subKey}.${field.key} is "${actual || "(unset)"}", expected "${field.expected}".`,
        );
      }
    }
  }

  const entry = readGitlinkEntry(root, config.submodulePath);
  if (
    !entry ||
    entry.mode !== "160000" ||
    !entry.sha ||
    entry.path !== config.submodulePath
  ) {
    errors.push(
      `${config.submodulePath} is not a Git mode 160000 gitlink entry (got ${entry ? `${entry.mode} at ${entry.path ?? "(multiple)"} (${entry.entries} entries)` : "none"}).`,
    );
  }

  const submoduleDir = path.join(root, config.submodulePath);
  const initialized = isSubmoduleInitialized(submoduleDir);
  if (initialized) {
    try {
      assertOriginMatchesFork(submoduleDir, config);
    } catch (error) {
      errors.push(error instanceof Error ? error.message : String(error));
    }

    const licensePath = path.join(submoduleDir, "LICENSE.md");
    if (!existsSync(licensePath)) {
      errors.push(
        `Missing ${config.submodulePath}/LICENSE.md (MIT license attribution required).`,
      );
    } else {
      const licenseText = readFileSync(licensePath, "utf8");
      if (
        !/MIT License/u.test(licenseText) ||
        !/Copyright/iu.test(licenseText)
      ) {
        errors.push(
          `${config.submodulePath}/LICENSE.md must preserve the MIT License and upstream Copyright notice.`,
        );
      }
    }
  }

  const importViolations = scanRelayImportsForSubmodule(
    root,
    config.submodulePath,
  );
  if (importViolations.length > 0) {
    errors.push(
      `Relay code must not import from ${config.submodulePath}: ${importViolations.join(", ")}`,
    );
  }

  if (errors.length > 0) {
    throw new Error(
      `Elmo submodule verification failed:\n- ${errors.join("\n- ")}`,
    );
  }

  return [
    `Verified ${config.submodulePath} submodule:`,
    `  - .gitmodules: path=${config.submodulePath}, url=${config.forkUrl}, branch=${config.forkBranch}`,
    `  - gitlink:     mode 160000 @ ${entry.sha}`,
    `  - license:     ${initialized ? "MIT LICENSE.md present" : "skipped (submodule not checked out)"}`,
    `  - isolation:   zero imports from ${config.submodulePath} in Relay sources`,
  ].join("\n");
}

function main() {
  const [command, ...rest] = process.argv.slice(2);
  const root = repoRoot(process.cwd());
  const config = readConfig(root, process.env);

  let output;
  switch (command) {
    case "init":
      output = initSubmodule(root, config);
      break;
    case "status":
      output = statusSubmodule(root, config, {
        fetch: rest.includes("--fetch"),
      });
      break;
    case "diff":
      output = diffSubmodule(root, config);
      break;
    case "pull":
      output = pullForkSubmodule(root, config);
      break;
    case "pull-upstream":
      output = pullUpstreamIntoSubmodule(root, config);
      break;
    case "verify":
      output = verifySubmodule(root, config);
      break;
    default:
      console.error(
        "Usage: node scripts/elmo-submodule.mjs <init|status|diff|pull|pull-upstream|verify>",
      );
      process.exit(2);
  }

  console.log(output);
}

try {
  main();
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
}
