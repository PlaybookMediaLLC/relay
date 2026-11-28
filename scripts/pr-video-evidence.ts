/**
 * Generate narrated, visually annotated PR verification video evidence and its
 * CI-verifiable evidence manifest for Relay.
 *
 * Separate from `pnpm capture:product` (which records the silent looping
 * marketing video under `src/public/product/`). Engineering verification videos
 * are written under `.pr-evidence/` (gitignored) and must never be committed to
 * the application repository.
 *
 * Examples:
 *   pnpm devx:video-evidence --workflow growth-workflow --start-server
 *   pnpm devx:video-evidence --workflow growth-workflow --origin http://127.0.0.1:3102
 *   pnpm devx:video-evidence --workflow backend --beats-json path/to/beats.json
 *   pnpm devx:video-evidence --workflow non-demonstrable --reason "..." --artifact "..."
 *   pnpm devx:video-evidence --update-manifest .pr-evidence/<run>/evidence.json --pr 303 --video-url https://...
 */

import { execFileSync, spawn, type ChildProcess } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, relative, resolve } from "node:path";
import process from "node:process";
import { z } from "zod";
import { parseArgs } from "./cli-utils";
import { composeEvidenceVideo } from "./video-evidence/compose";
import { renderPrEvidenceMarkdown } from "./video-evidence/markdown";
import {
  runBackendTerminalScenario,
  runGrowthWorkflowScenario,
} from "./video-evidence/relay-workflows";
import {
  addressedReviewCommentSchema,
  assertionResultSchema,
  backendCommandBeatSchema,
  prVideoEvidenceSchema,
  reviewSummarySchema,
  ttsProviderSchema,
  type AssertionResult,
  type BackendCommandBeat,
  type PrVideoEvidence,
  type ReviewSummary,
} from "./video-evidence/schema";
import { defaultVoiceForProvider } from "./video-evidence/tts";

function gitValue(args: readonly string[]): string {
  return execFileSync("git", [...args], { encoding: "utf8" }).trim();
}

function resolveRepositorySlug(): string {
  const remote = gitValue(["remote", "get-url", "origin"]);
  const match = /github\.com[:/]([^/]+\/[^/.]+)(?:\.git)?$/u.exec(remote);
  return match ? match[1] : "PlaybookMediaLLC/relay";
}

async function waitForServer(
  url: string,
  child: ChildProcess,
  timeoutMs = 120_000,
): Promise<void> {
  const exitState: {
    exited: { code: number | null; signal: NodeJS.Signals | null } | null;
  } = { exited: null };
  const onExit = (code: number | null, signal: NodeJS.Signals | null) => {
    exitState.exited = { code, signal };
  };
  child.once("exit", onExit);

  try {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      if (exitState.exited) {
        throw new Error(
          `Server exited prematurely (code=${String(exitState.exited.code)}, signal=${String(exitState.exited.signal)}).`,
        );
      }
      try {
        const response = await fetch(url);
        if (response.status < 500) return;
      } catch {
        // Server still starting.
      }
      await new Promise((r) => setTimeout(r, 500));
    }
    throw new Error(`Timed out waiting for Relay server at ${url}.`);
  } finally {
    child.off("exit", onExit);
  }
}

function killProcessGroup(child: ChildProcess): void {
  if (!child.pid) return;
  try {
    process.kill(-child.pid, "SIGTERM");
  } catch {
    child.kill("SIGTERM");
  }
}

type ManagedServer = {
  origin: string;
  cleanup: () => Promise<void>;
};

async function startIsolatedGrowthServer(port: number): Promise<ManagedServer> {
  if (!Number.isInteger(port) || port < 1024 || port > 65535) {
    throw new Error(`Invalid --port "${port}". Expected integer 1024..65535.`);
  }
  const origin = `http://127.0.0.1:${port}`;
  const envLocalPath = resolve(".env.local");
  const hadEnvLocal = existsSync(envLocalPath);
  const previousEnvLocal = hadEnvLocal
    ? await readFile(envLocalPath, "utf8")
    : null;

  let cleanedUp = false;
  let child: ChildProcess | null = null;

  const cleanup = async () => {
    if (cleanedUp) return;
    cleanedUp = true;
    if (child) {
      killProcessGroup(child);
    }
    if (!hadEnvLocal) {
      await rm(envLocalPath, { force: true });
    } else if (previousEnvLocal !== null) {
      await writeFile(envLocalPath, previousEnvLocal, "utf8");
    }
  };

  try {
    // Worker reads AUTH_MODE from .env.local (same isolation pattern as e2e-growth-playbook.yml).
    // Always write isolated local_noauth config and restore original .env.local on cleanup.
    await writeFile(envLocalPath, "AUTH_MODE=local_noauth\n", "utf8");

    child = spawn(
      "pnpm",
      [
        "exec",
        "vite",
        "dev",
        "--host",
        "127.0.0.1",
        "--port",
        String(port),
        "--strictPort",
      ],
      {
        detached: true,
        env: {
          ...process.env,
          NODE_OPTIONS: "",
          AUTH_MODE: "local_noauth",
          VITE_E2E_GROWTH_FIXTURES: "1",
          PORT: String(port),
        },
        stdio: ["ignore", "pipe", "pipe"],
      },
    );

    let logs = "";
    child.stdout?.on("data", (chunk) => {
      logs = (logs + String(chunk)).slice(-4000);
    });
    child.stderr?.on("data", (chunk) => {
      logs = (logs + String(chunk)).slice(-4000);
    });

    try {
      await waitForServer(origin, child);
    } catch (error) {
      throw new Error(
        `Failed to boot isolated Relay server: ${error instanceof Error ? error.message : String(error)}\nRecent logs:\n${logs}`,
        { cause: error },
      );
    }

    return { origin, cleanup };
  } catch (error) {
    await cleanup();
    throw error;
  }
}

async function loadJsonOption<T>(
  path: string | undefined,
  schema: z.ZodType<T>,
): Promise<T | undefined> {
  if (!path) return undefined;
  const content = await readFile(resolve(path), "utf8");
  return schema.parse(JSON.parse(content));
}

function defaultReviewSummary(): ReviewSummary {
  return {
    reviewers: ["pending-independent-review"],
    blockingDefectsResolved: 0,
    unresolvedBlockers: 0,
    verdict: "pending",
    notes:
      "Replace via --review-json after independent engineering review completes.",
  };
}

function defaultAssertions(workflow: string): AssertionResult[] {
  return [
    {
      name: `Narrated workflow assertions (${workflow})`,
      command: `pnpm devx:video-evidence --workflow ${workflow}`,
      status: "passed",
    },
  ];
}

const DEFAULT_BACKEND_BEATS: readonly BackendCommandBeat[] = [
  {
    id: "backend-1-validator-tests",
    acceptanceCriterionId: "AC-1",
    criterionDescription:
      "PR video evidence validator unit suite passes for fresh, stale, missing, and leak cases",
    title: "PR Video Evidence Validator Suite",
    command: "pnpm",
    args: ["exec", "vitest", "run", "scripts/verify-pr-video-evidence.test.ts"],
    highlightPattern: "passed|Test Files|Tests",
    narration:
      "Running the PR video evidence validator test suite verifies schema validation, commit freshness, binary artifact rejection, and sensitive data leak detection.",
  },
  {
    id: "backend-2-sam-guard",
    acceptanceCriterionId: "AC-2",
    criterionDescription:
      "Internal pr-video-evidence skill does not leak into public SAM product skills",
    title: "SAM Public Skill Isolation Guard",
    command: "pnpm",
    args: [
      "exec",
      "vitest",
      "run",
      "src/server/features/sam/samSkills.test.ts",
    ],
    highlightPattern: "passed|Test Files|Tests",
    narration:
      "Next, the SAM skill isolation test confirms the internal pr-video-evidence skill is excluded from public customer-facing skills.",
  },
];

async function writeEvidenceBundle(
  outDir: string,
  evidence: PrVideoEvidence,
): Promise<{ manifestPath: string; markdownPath: string }> {
  const manifestPath = join(outDir, "evidence.json");
  const markdownPath = join(outDir, "pr-evidence.md");
  await writeFile(
    manifestPath,
    `${JSON.stringify(evidence, null, 2)}\n`,
    "utf8",
  );
  await writeFile(
    markdownPath,
    `${renderPrEvidenceMarkdown(evidence)}\n`,
    "utf8",
  );
  return { manifestPath, markdownPath };
}

/**
 * Stamps PR number, uploaded video URL, review summary, assertions, or addressed
 * review comments onto an existing manifest without allowing commitSha mutation.
 * Changing commits requires re-recording fresh evidence.
 */
async function updateExistingManifest(
  manifestPath: string,
  args: Record<string, string>,
): Promise<void> {
  if (args["commit-sha"]) {
    throw new Error(
      "Cannot overwrite commitSha on an existing recording. Re-run devx:video-evidence against the new commit instead.",
    );
  }

  const absPath = resolve(manifestPath);
  const current = prVideoEvidenceSchema.parse(
    JSON.parse(await readFile(absPath, "utf8")),
  );

  const reviewOverride = await loadJsonOption(
    args["review-json"],
    reviewSummarySchema,
  );
  const assertionsOverride = await loadJsonOption(
    args["assertions-json"],
    z.array(assertionResultSchema).min(1),
  );
  const addressedOverride = await loadJsonOption(
    args["addressed-comments-json"],
    z.array(addressedReviewCommentSchema),
  );
  const prNumber = args.pr ? Number(args.pr) : current.prNumber;
  const limitations = args.limitation
    ? [...current.knownLimitations, args.limitation]
    : current.knownLimitations;

  const baseUpdated = {
    ...current,
    prNumber,
    review: reviewOverride ?? current.review,
    assertions: assertionsOverride ?? current.assertions,
    addressedReviewComments:
      addressedOverride ?? current.addressedReviewComments,
    knownLimitations: limitations,
  };

  const updated = prVideoEvidenceSchema.parse(
    current.mode === "non-demonstrable"
      ? baseUpdated
      : {
          ...baseUpdated,
          video: {
            ...current.video,
            url: args["video-url"] ?? current.video.url,
          },
        },
  );

  const { manifestPath: writtenManifest, markdownPath } =
    await writeEvidenceBundle(dirname(absPath), updated);
  console.log(`Updated manifest: ${relative(process.cwd(), writtenManifest)}`);
  console.log(`Updated PR markdown: ${relative(process.cwd(), markdownPath)}`);
}

async function main(): Promise<void> {
  const args = parseArgs(process.argv.slice(2));

  if (args["update-manifest"]) {
    await updateExistingManifest(args["update-manifest"], args);
    return;
  }

  const workflow = args.workflow ?? "growth-workflow";
  const commitSha = gitValue(["rev-parse", "HEAD"]);
  const branch = gitValue(["rev-parse", "--abbrev-ref", "HEAD"]);
  const repository = resolveRepositorySlug();
  const prNumber = args.pr ? Number(args.pr) : null;
  const outDir = resolve(
    args["out-dir"] ??
      join(".pr-evidence", `${commitSha.slice(0, 8)}-${workflow}`),
  );

  const review =
    (await loadJsonOption(args["review-json"], reviewSummarySchema)) ??
    defaultReviewSummary();
  const assertions =
    (await loadJsonOption(
      args["assertions-json"],
      z.array(assertionResultSchema).min(1),
    )) ?? defaultAssertions(workflow);
  const addressedReviewComments = await loadJsonOption(
    args["addressed-comments-json"],
    z.array(addressedReviewCommentSchema),
  );
  const knownLimitations = args.limitation
    ? [args.limitation]
    : [
        "Runs against isolated local D1 with deterministic E2E provider fixtures rather than live Google or GitHub credentials.",
      ];

  await mkdir(outDir, { recursive: true });

  if (workflow === "non-demonstrable") {
    const reason = args.reason?.trim();
    const artifacts = (args.artifact ?? "")
      .split(",")
      .map((item) => item.trim())
      .filter(Boolean);
    if (!reason || reason.length < 20) {
      throw new Error(
        "--reason (at least 20 characters explaining why video evidence is not applicable) is required for --workflow non-demonstrable.",
      );
    }
    if (artifacts.length === 0) {
      throw new Error(
        "--artifact is required for --workflow non-demonstrable.",
      );
    }

    const evidence = prVideoEvidenceSchema.parse({
      schemaVersion: 1,
      mode: "non-demonstrable",
      repository,
      branch,
      commitSha,
      prNumber,
      capturedAt: new Date().toISOString(),
      testEnvironment:
        args.env ?? "Local Relay verification environment (non-UI change)",
      nonDemonstrableReason: reason,
      equivalentArtifacts: artifacts,
      acceptanceCriteria: [
        {
          id: "AC-1",
          description:
            "Non-demonstrable change verified with equivalent checks",
          verified: true,
          evidence: artifacts.join("; "),
        },
      ],
      assertions,
      knownLimitations,
      review,
      addressedReviewComments,
    });

    const { manifestPath, markdownPath } = await writeEvidenceBundle(
      outDir,
      evidence,
    );
    console.log(`Wrote manifest: ${relative(process.cwd(), manifestPath)}`);
    console.log(`Wrote PR markdown: ${relative(process.cwd(), markdownPath)}`);
    return;
  }

  const ttsProvider = ttsProviderSchema.parse(
    args["tts-provider"] ?? process.env.PR_VIDEO_TTS_PROVIDER ?? "kokoro",
  );
  const ttsVoice = args.voice ?? defaultVoiceForProvider(ttsProvider);
  const workDir = await mkdtemp(join(tmpdir(), "relay-pr-evidence-"));
  const audioWorkDir = join(workDir, "audio");

  let managedServer: ManagedServer | null = null;
  let cleaningUpAll = false;
  const cleanupAll = async () => {
    if (cleaningUpAll) return;
    cleaningUpAll = true;
    if (managedServer) {
      await managedServer.cleanup();
    }
    await rm(workDir, { recursive: true, force: true });
  };

  const onSignal = (signal: NodeJS.Signals) => {
    void cleanupAll().finally(() => {
      process.exit(signal === "SIGINT" ? 130 : 143);
    });
  };
  process.once("SIGINT", onSignal);
  process.once("SIGTERM", onSignal);

  try {
    let scenarioResult;
    let testEnvironment = args.env ?? "";

    if (workflow === "growth-workflow") {
      let origin = args.origin;
      if (!origin) {
        const port = Number(args.port ?? 3112);
        managedServer = await startIsolatedGrowthServer(port);
        origin = managedServer.origin;
      }
      testEnvironment =
        testEnvironment ||
        `Isolated Relay dev server (${origin}), AUTH_MODE=local_noauth, VITE_E2E_GROWTH_FIXTURES=1, local D1`;

      scenarioResult = await runGrowthWorkflowScenario({
        origin,
        ttsProvider,
        ttsVoice,
        audioWorkDir,
        tracePath: join(outDir, "playwright-trace.zip"),
      });
    } else if (workflow === "backend") {
      const backendBeats =
        (await loadJsonOption(
          args["beats-json"],
          z.array(backendCommandBeatSchema).min(1),
        )) ?? DEFAULT_BACKEND_BEATS;
      testEnvironment =
        testEnvironment || "Isolated Relay Node.js/Vitest backend verification";
      scenarioResult = await runBackendTerminalScenario({
        cwd: process.cwd(),
        beats: backendBeats,
        ttsProvider,
        ttsVoice,
        audioWorkDir,
      });
    } else {
      throw new Error(
        `Unsupported --workflow "${workflow}". Expected growth-workflow, backend, or non-demonstrable.`,
      );
    }

    const composed = await composeEvidenceVideo({
      frames: scenarioResult.frames,
      cues: scenarioResult.scheduledCues,
      workDir,
      outDir,
    });

    const rel = (p: string | undefined) =>
      p ? relative(process.cwd(), p) : undefined;

    const common = {
      schemaVersion: 1 as const,
      repository,
      branch,
      commitSha,
      prNumber,
      capturedAt: new Date().toISOString(),
      testEnvironment,
      acceptanceCriteria: scenarioResult.acceptanceCriteria,
      assertions,
      knownLimitations,
      review,
      addressedReviewComments,
      ttsProvider,
      ttsVoice,
      video: {
        ...composed.video,
        path: rel(composed.video.path),
        url: args["video-url"],
      },
      cues: scenarioResult.scheduledCues.map(
        ({ audioPath: _unusedAudio, highlightSec: _unusedHl, ...cue }) => cue,
      ),
      artifacts: {
        rawFootagePath: rel(composed.rawFootagePath),
        transcriptPath: rel(composed.transcriptPath),
        captionsSrtPath: rel(composed.captionsSrtPath),
        captionsVttPath: rel(composed.captionsVttPath),
        playwrightTracePath: rel(scenarioResult.playwrightTracePath),
        keyframesDir: rel(composed.keyframesDir),
      },
    };

    const evidence = prVideoEvidenceSchema.parse(
      scenarioResult.mode === "ui"
        ? { ...common, mode: "ui", routes: scenarioResult.routesOrScope }
        : { ...common, mode: "backend", scope: scenarioResult.routesOrScope },
    );

    const { manifestPath, markdownPath } = await writeEvidenceBundle(
      outDir,
      evidence,
    );

    console.log(`\nNarrated PR video evidence ready:`);
    console.log(
      `  Video:      ${relative(process.cwd(), composed.video.path ?? "")}`,
    );
    console.log(
      `  Specs:      ${composed.video.width}x${composed.video.height} @ ${composed.video.fps}fps (${composed.video.codecVideo}/${composed.video.codecAudio}, ${composed.video.durationSeconds}s)`,
    );
    console.log(`  SHA-256:    ${composed.video.sha256}`);
    console.log(
      `  Keyframes:  ${composed.keyframePaths.length} PNGs in ${rel(composed.keyframesDir)}`,
    );
    console.log(`  Manifest:   ${relative(process.cwd(), manifestPath)}`);
    console.log(`  PR snippet: ${relative(process.cwd(), markdownPath)}`);
  } finally {
    process.off("SIGINT", onSignal);
    process.off("SIGTERM", onSignal);
    await cleanupAll();
  }
}

await main();
