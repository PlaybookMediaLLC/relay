import { execFileSync } from "node:child_process";
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";

const SCRIPT_PATH = fileURLToPath(
  new URL("./elmo-submodule.mjs", import.meta.url),
);

function buildIsolatedGitEnv(): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { ...process.env };
  for (const key of [
    "GIT_DIR",
    "GIT_WORK_TREE",
    "GIT_INDEX_FILE",
    "GIT_COMMON_DIR",
    "ELMO_SUBMODULE_PATH",
    "ELMO_FORK_URL",
    "ELMO_FORK_BRANCH",
    "ELMO_UPSTREAM_URL",
    "ELMO_UPSTREAM_BRANCH",
    "ELMO_UPSTREAM_REMOTE",
    "ELMO_SYNC_BRANCH",
  ]) {
    delete env[key];
  }
  return {
    ...env,
    GIT_CONFIG_NOSYSTEM: "1",
    GIT_CONFIG_GLOBAL: "/dev/null",
    GIT_AUTHOR_NAME: "Relay Test",
    GIT_AUTHOR_EMAIL: "test@relay.invalid",
    GIT_COMMITTER_NAME: "Relay Test",
    GIT_COMMITTER_EMAIL: "test@relay.invalid",
    GIT_CONFIG_COUNT: "1",
    GIT_CONFIG_KEY_0: "protocol.file.allow",
    GIT_CONFIG_VALUE_0: "always",
  };
}

const GIT_ENV = buildIsolatedGitEnv();
const tempDirs: string[] = [];

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) rmSync(dir, { recursive: true, force: true });
  }
});

function git(cwd: string, args: readonly string[]): string {
  return execFileSync("git", [...args], {
    cwd,
    env: GIT_ENV,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  }).trim();
}

function runScript(
  cwd: string,
  args: readonly string[],
  extraEnv: Record<string, string>,
):
  | { ok: true; stdout: string }
  | { ok: false; stderr: string; status: number } {
  try {
    const stdout = execFileSync(process.execPath, [SCRIPT_PATH, ...args], {
      cwd,
      env: { ...GIT_ENV, ...extraEnv },
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    });
    return { ok: true, stdout };
  } catch (error) {
    const stderr =
      error instanceof Error && "stderr" in error ? String(error.stderr) : "";
    const status =
      error instanceof Error &&
      "status" in error &&
      typeof error.status === "number"
        ? error.status
        : 1;
    return { ok: false, stderr, status };
  }
}

function expectOk(
  cwd: string,
  args: readonly string[],
  env: Record<string, string>,
): string {
  const res = runScript(cwd, args, env);
  expect(
    res.ok,
    res.ok ? "" : `Expected success, got stderr:\n${res.stderr}`,
  ).toBe(true);
  return res.ok ? res.stdout : "";
}

function expectFail(
  cwd: string,
  args: readonly string[],
  env: Record<string, string>,
): string {
  const res = runScript(cwd, args, env);
  expect(
    res.ok,
    res.ok ? `Expected failure, got stdout:\n${res.stdout}` : "",
  ).toBe(false);
  return res.ok ? "" : res.stderr;
}

function createFixtureRepos() {
  const root = mkdtempSync(path.join(tmpdir(), "elmo-submodule-test-"));
  tempDirs.push(root);

  const upstreamBare = path.join(root, "upstream.git");
  const forkBare = path.join(root, "fork.git");
  const seedWork = path.join(root, "seed");
  const relayRepo = path.join(root, "relay");

  git(root, ["init", "--bare", "-b", "main", upstreamBare]);
  git(root, ["init", "--bare", "-b", "main", forkBare]);

  mkdirSync(seedWork);
  git(seedWork, ["init", "-b", "main"]);
  writeFileSync(
    path.join(seedWork, "LICENSE.md"),
    "MIT License\n\nCopyright (c) 2026 Blue Whale Software, LLC\n",
  );
  writeFileSync(path.join(seedWork, "README.md"), "# Elmo\n");
  git(seedWork, ["add", "."]);
  git(seedWork, ["commit", "-m", "chore: initial elmo commit"]);
  git(seedWork, ["remote", "add", "upstream", upstreamBare]);
  git(seedWork, ["remote", "add", "fork", forkBare]);
  git(seedWork, ["push", "upstream", "main"]);
  git(seedWork, ["push", "fork", "main"]);

  mkdirSync(relayRepo);
  git(relayRepo, ["init", "-b", "develop"]);
  mkdirSync(path.join(relayRepo, "src"), { recursive: true });
  writeFileSync(
    path.join(relayRepo, "src", "index.ts"),
    "export const ok = 1;\n",
  );
  git(relayRepo, ["submodule", "add", "-b", "main", forkBare, "vendor/elmo"]);
  git(relayRepo, ["add", "."]);
  git(relayRepo, ["commit", "-m", "chore: add elmo submodule"]);

  const env = {
    ELMO_SUBMODULE_PATH: "vendor/elmo",
    ELMO_FORK_URL: forkBare,
    ELMO_FORK_BRANCH: "main",
    ELMO_UPSTREAM_URL: upstreamBare,
    ELMO_UPSTREAM_BRANCH: "main",
  };

  let commitCounter = 0;
  const commitToRepo = (
    bareRepo: string,
    files: Record<string, string>,
    message: string,
  ): string => {
    commitCounter += 1;
    const work = path.join(root, `work-${commitCounter}`);
    git(root, ["clone", "--branch", "main", bareRepo, work]);
    for (const [relPath, content] of Object.entries(files)) {
      const fullPath = path.join(work, relPath);
      mkdirSync(path.dirname(fullPath), { recursive: true });
      writeFileSync(fullPath, content);
    }
    git(work, ["add", "."]);
    git(work, ["commit", "-m", message]);
    const sha = git(work, ["rev-parse", "HEAD"]);
    git(work, ["push", "origin", "main"]);
    return sha;
  };

  return { root, upstreamBare, forkBare, relayRepo, env, commitToRepo };
}

describe("elmo-submodule CLI", { timeout: 30_000 }, () => {
  it("supports fresh uninitialized clones, init, verify, status, pull, and diff", () => {
    const fixture = createFixtureRepos();
    const freshClone = path.join(fixture.root, "relay-fresh");
    git(fixture.root, ["clone", fixture.relayRepo, freshClone]);

    // CI-style uninitialized checkout passes verify with license check skipped
    const uninitVerify = expectOk(freshClone, ["verify"], fixture.env);
    expect(uninitVerify).toContain("mode 160000");
    expect(uninitVerify).toContain("skipped (submodule not checked out)");

    // Initializing clones vendor/elmo and registers the upstream remote
    const initOut = expectOk(freshClone, ["init"], fixture.env);
    expect(initOut).toContain('Remote "upstream"');

    const initVerify = expectOk(freshClone, ["verify"], fixture.env);
    expect(initVerify).toContain("MIT LICENSE.md present");

    // No-op pull when fork has no new commits
    expect(expectOk(freshClone, ["pull"], fixture.env)).toContain(
      "already up to date",
    );

    // Push a new commit touching API routes and migrations to the fork
    const newForkSha = fixture.commitToRepo(
      fixture.forkBare,
      {
        "apps/web/src/routes/api/v1/health.ts": "export const ok = true;\n",
        "packages/db/drizzle/0001_init.sql": "CREATE TABLE t (id int);\n",
      },
      "feat: add health endpoint and migration",
    );

    expect(expectOk(freshClone, ["status", "--fetch"], fixture.env)).toContain(
      "1 commit(s) ahead of checkout",
    );

    const pullOut = expectOk(freshClone, ["pull"], fixture.env);
    expect(pullOut).toContain(newForkSha.slice(0, 12));
    expect(pullOut).toContain("REST API routes");
    expect(pullOut).toContain("Database schema / migrations");

    const checkedOutSha = git(path.join(freshClone, "vendor/elmo"), [
      "rev-parse",
      "HEAD",
    ]);
    expect(checkedOutSha).toBe(newForkSha);

    expect(expectOk(freshClone, ["diff"], fixture.env)).toContain(
      "feat: add health endpoint and migration",
    );
  });

  it("fails closed on dirty submodule, wrong origin remote, or unsafe config flags", () => {
    const fixture = createFixtureRepos();
    const subDir = path.join(fixture.relayRepo, "vendor/elmo");

    // Unsafe flag/protocol/path injection rejected before running git
    expect(
      expectFail(fixture.relayRepo, ["pull"], {
        ...fixture.env,
        ELMO_FORK_BRANCH: "--upload-pack=id",
      }),
    ).toContain("Invalid ELMO_FORK_BRANCH");
    expect(
      expectFail(fixture.relayRepo, ["init"], {
        ...fixture.env,
        ELMO_UPSTREAM_URL: "ext::sh -c id",
      }),
    ).toContain("Invalid or unsafe ELMO_UPSTREAM_URL");
    expect(
      expectFail(fixture.relayRepo, ["verify"], {
        ...fixture.env,
        ELMO_SUBMODULE_PATH: "../escape",
      }),
    ).toContain("Invalid ELMO_SUBMODULE_PATH");

    // Wrong origin remote (pointing directly at upstream) rejected
    git(subDir, ["remote", "set-url", "origin", fixture.upstreamBare]);
    expect(expectFail(fixture.relayRepo, ["pull"], fixture.env)).toContain(
      "origin remote is",
    );
    git(subDir, ["remote", "set-url", "origin", fixture.forkBare]);

    // Uncommitted local changes rejected
    writeFileSync(path.join(subDir, "README.md"), "# Dirty edit\n");
    expect(expectFail(fixture.relayRepo, ["pull"], fixture.env)).toContain(
      "uncommitted changes",
    );
  });

  it("merges upstream onto a review branch without flagging fork-only files, and fails closed on conflicts", () => {
    const fixture = createFixtureRepos();

    // No-op when fork already matches upstream
    expect(
      expectOk(fixture.relayRepo, ["pull-upstream"], fixture.env),
    ).toContain("already contains all commits");

    // Diverged fork with its own migration + independent upstream provider commit
    fixture.commitToRepo(
      fixture.forkBare,
      { "packages/db/drizzle/9999_playbook_only.sql": "SELECT 1;\n" },
      "chore: playbook fork-only migration",
    );
    fixture.commitToRepo(
      fixture.upstreamBare,
      { "packages/lib/src/providers/new-provider.ts": "export const p = 1;\n" },
      "feat: add upstream provider",
    );

    const syncOut = expectOk(fixture.relayRepo, ["pull-upstream"], {
      ...fixture.env,
      ELMO_SYNC_BRANCH: "sync/upstream-clean",
    });
    expect(syncOut).toContain('branch "sync/upstream-clean"');
    expect(syncOut).toContain("AI collection providers");
    expect(syncOut).not.toContain("9999_playbook_only.sql");
    expect(
      git(path.join(fixture.relayRepo, "vendor/elmo"), [
        "rev-parse",
        "--abbrev-ref",
        "HEAD",
      ]),
    ).toBe("sync/upstream-clean");

    // Refuses to overwrite an existing sync branch
    expect(
      expectFail(fixture.relayRepo, ["pull-upstream"], {
        ...fixture.env,
        ELMO_SYNC_BRANCH: "sync/upstream-clean",
      }),
    ).toContain("already exists");

    // Divergent edits to the same file fail closed with conflict details
    fixture.commitToRepo(
      fixture.forkBare,
      { "README.md": "# Fork customization\n" },
      "chore: fork readme change",
    );
    fixture.commitToRepo(
      fixture.upstreamBare,
      { "README.md": "# Upstream conflicting rewrite\n" },
      "docs: upstream readme rewrite",
    );

    const conflictErr = expectFail(fixture.relayRepo, ["pull-upstream"], {
      ...fixture.env,
      ELMO_SYNC_BRANCH: "sync/upstream-conflict",
    });
    expect(conflictErr).toContain("Merge conflicts");
    expect(conflictErr).toContain("README.md");
  });

  it("enforces verify guards for imports, symlink loops, MIT license, .gitmodules, and 160000 gitlink", () => {
    const fixture = createFixtureRepos();
    const licensePath = path.join(
      fixture.relayRepo,
      "vendor/elmo",
      "LICENSE.md",
    );
    const originalLicense = readFileSync(licensePath, "utf8");

    // Cyclic symlink under src/ must not crash verify
    symlinkSync(
      path.join(fixture.relayRepo, "src"),
      path.join(fixture.relayRepo, "src", "loop"),
    );
    expect(expectOk(fixture.relayRepo, ["verify"], fixture.env)).toContain(
      "zero imports from vendor/elmo",
    );
    rmSync(path.join(fixture.relayRepo, "src", "loop"));

    // Forbidden runtime import in Relay src/
    const badImport = path.join(fixture.relayRepo, "src", "bad.ts");
    writeFileSync(
      badImport,
      'import { x } from "../vendor/elmo/packages/lib/src/index";\nexport { x };\n',
    );
    const importErr = expectFail(fixture.relayRepo, ["verify"], fixture.env);
    expect(importErr).toContain("must not import from vendor/elmo");
    expect(importErr).toContain("src/bad.ts");
    rmSync(badImport);

    // Missing MIT license (restored immediately so subsequent checks stay isolated)
    rmSync(licensePath);
    expect(expectFail(fixture.relayRepo, ["verify"], fixture.env)).toContain(
      "LICENSE.md",
    );
    writeFileSync(licensePath, originalLicense);

    // Wrong .gitmodules URL rejected on its own
    expect(
      expectFail(fixture.relayRepo, ["verify"], {
        ...fixture.env,
        ELMO_FORK_URL: "https://github.com/elmohq/elmo.git",
      }),
    ).toContain(".gitmodules submodule.vendor/elmo.url");

    // Regular tracked directory instead of mode 160000 gitlink rejected
    git(fixture.relayRepo, ["rm", "-f", "vendor/elmo"]);
    mkdirSync(path.join(fixture.relayRepo, "vendor/elmo"), { recursive: true });
    writeFileSync(
      path.join(fixture.relayRepo, "vendor/elmo", "copied.txt"),
      "not a submodule\n",
    );
    git(fixture.relayRepo, ["add", "vendor/elmo/copied.txt"]);
    expect(expectFail(fixture.relayRepo, ["verify"], fixture.env)).toContain(
      "not a Git mode 160000 gitlink entry",
    );
  });
});
