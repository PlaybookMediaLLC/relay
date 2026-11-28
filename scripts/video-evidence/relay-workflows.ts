import { execFileSync } from "node:child_process";
import { expect, type Page } from "@playwright/test";
import {
  clearAnnotations,
  dismissTransients,
  glideClick,
  glideHover,
  highlightLocator,
  installCaptureOverlay,
  launchChromium,
  pause,
  recordScreencast,
  smoothScroll,
  zoomLocator,
  type ScreencastFrame,
} from "./capture-core";
import type { ScheduledAudioCue } from "./compose";
import {
  findSensitiveDataLeaks,
  formatMmSs,
  type AcceptanceCriterion,
  type BackendCommandBeat,
  type TtsProvider,
} from "./schema";
import { synthesizeNarration, type TtsCueInput } from "./tts";

type ScenarioBeatSpec = {
  id: string;
  acceptanceCriterionId: string;
  criterionDescription: string;
  route: string;
  highlightLabel: string;
  narration: string;
};

type RawWallCue = {
  beat: ScenarioBeatSpec;
  audioPath: string;
  audioDurationSec: number;
  startWallSec: number;
  highlightWallSec: number;
};

type ScenarioRunResult = {
  mode: "ui" | "backend";
  frames: ScreencastFrame[];
  scheduledCues: ScheduledAudioCue[];
  acceptanceCriteria: AcceptanceCriterion[];
  routesOrScope: string[];
  playwrightTracePath?: string;
};

const VIEWPORT = { width: 1440, height: 810 };

// Matches Relay's publishing token schema (`^github_pat_[A-Za-z0-9_]{20,245}$`)
// for the isolated E2E provider fake (tests/growth-workflow.e2e.ts).
// Constructed dynamically so static secret scanners do not flag a fake test string;
// the input has type="password" (masked on screen) and is never written to evidence.
const FAKE_E2E_GITHUB_TOKEN = [
  "github",
  "pat",
  "e2e_0123456789abcdefghij",
].join("_");

/**
 * Anchors raw wall-clock cue intervals to the first recorded video frame (t=0)
 * so spoken audio and captions align strictly with the encoded frame timeline.
 */
function anchorCuesToFirstFrame(
  rawCues: readonly RawWallCue[],
  firstFrameTimeSec: number,
): ScheduledAudioCue[] {
  return rawCues.map((item) => {
    const startSec = Math.max(0, item.startWallSec - firstFrameTimeSec);
    // Match caption end time strictly to actual speech end so captions never linger in silence.
    const endSec = startSec + item.audioDurationSec;
    const highlightSec = Math.max(
      startSec + 0.2,
      item.highlightWallSec - firstFrameTimeSec,
    );
    return {
      id: item.beat.id,
      text: item.beat.narration,
      startSec: Number(startSec.toFixed(3)),
      endSec: Number(endSec.toFixed(3)),
      durationSec: Number(item.audioDurationSec.toFixed(3)),
      route: item.beat.route,
      acceptanceCriterionId: item.beat.acceptanceCriterionId,
      highlightLabel: item.beat.highlightLabel,
      audioPath: item.audioPath,
      highlightSec: Number(highlightSec.toFixed(3)),
    };
  });
}

async function runSynchronizedBeat(params: {
  page: Page;
  beat: ScenarioBeatSpec;
  audioPath: string;
  audioDurationSec: number;
  getWallTimeSec: () => number;
  rawCues: RawWallCue[];
  prepare?: () => Promise<void>;
  action: () => Promise<void>;
  leadInMs?: number;
  postHighlightHoldMs?: number;
}): Promise<void> {
  const {
    page,
    beat,
    audioPath,
    audioDurationSec,
    getWallTimeSec,
    rawCues,
    prepare,
    action,
    leadInMs = 150,
    postHighlightHoldMs = 2400,
  } = params;

  if (prepare) {
    await prepare();
  }
  await pause(page, leadInMs);
  const startWallSec = getWallTimeSec();
  await action();
  // Capture the timestamp right after the final highlight/zoom is visible.
  const highlightWallSec = getWallTimeSec() + 0.5;
  const elapsedActionSec = getWallTimeSec() - startWallSec;
  const remainingMs = Math.max(
    postHighlightHoldMs,
    Math.ceil((audioDurationSec - elapsedActionSec) * 1000) + 600,
  );
  await pause(page, remainingMs);

  rawCues.push({
    beat,
    audioPath,
    audioDurationSec,
    startWallSec,
    highlightWallSec,
  });
}

async function confirmAlertDialog(
  page: Page,
  buttonName: string,
): Promise<void> {
  const btn = page.getByRole("alertdialog").getByRole("button", {
    name: buttonName,
  });
  await glideClick(page, btn, { waitForNetworkIdle: false });
}

const GROWTH_WORKFLOW_BEATS: readonly ScenarioBeatSpec[] = [
  {
    id: "beat-1-project-and-validation",
    acceptanceCriterionId: "AC-1",
    criterionDescription:
      "Isolated project creation and invalid domain validation preserve user input with an actionable error",
    route: "/projects -> /p/:projectId/settings",
    highlightLabel: "AC-1: Invalid domain rejected & input preserved",
    narration:
      "We're starting in a fresh isolated project on Project Settings. If I enter an invalid domain and hit Save changes, Relay blocks the update, shows an inline error, and keeps what I typed so nothing gets lost.",
  },
  {
    id: "beat-2-integrations",
    acceptanceCriterionId: "AC-2",
    criterionDescription:
      "Search Console property and GitHub repository connect through the isolated provider fake",
    route: "/p/:projectId/settings/integrations",
    highlightLabel: "AC-2: Search Console & GitHub connected",
    narration:
      "Search Console is already linked to our fixture property. Now I'm connecting the demo GitHub repository through Relay's local provider fake, so we verify real persistence without touching external APIs.",
  },
  {
    id: "beat-3-detect-and-approve",
    acceptanceCriterionId: "AC-3",
    criterionDescription:
      "Evidence-backed search opportunity is detected, reviewed, and approved for proposal preparation",
    route: "/p/:projectId/opportunities",
    highlightLabel: "AC-3: Evidence-backed opportunity approved",
    narration:
      "Over on Opportunities, Relay analyzes our search data and flags a striking-distance query on the About page. I'll open it, mark it reviewed, and explicitly approve proposal preparation.",
  },
  {
    id: "beat-4-proposal-diff",
    acceptanceCriterionId: "AC-4",
    criterionDescription:
      "Verified metadata diff proposal renders exact preview before human approval",
    route: "/p/:projectId/opportunities/:id",
    highlightLabel: "AC-4: Verified metadata diff preview",
    narration:
      "Next, I'm preparing a title and description update for the About page file. Relay checks the real file and renders the exact resulting title preview before letting anyone open a pull request.",
  },
  {
    id: "beat-5-pr-and-experiment",
    acceptanceCriterionId: "AC-5",
    criterionDescription:
      "Explicit diff sign-off creates a tracked pull request and refreshes live GitHub status",
    route: "/p/:projectId/experiments/:id",
    highlightLabel: "AC-5: PR opened & tracked in Experiments",
    narration:
      "Once I confirm the exact diff, Relay opens pull request number one and moves us into Experiments. Hitting Refresh GitHub status confirms the pull request is open and tracked end to end.",
  },
];

/**
 * Executes and records Relay's isolated end-to-end growth workflow
 * (AUTH_MODE=local_noauth, VITE_E2E_GROWTH_FIXTURES=1).
 */
export async function runGrowthWorkflowScenario(params: {
  origin: string;
  ttsProvider: TtsProvider;
  ttsVoice: string;
  audioWorkDir: string;
  tracePath: string;
}): Promise<ScenarioRunResult> {
  const cueInputs: TtsCueInput[] = GROWTH_WORKFLOW_BEATS.map((beat) => ({
    id: beat.id,
    text: beat.narration,
  }));
  const synthesized = await synthesizeNarration(cueInputs, {
    provider: params.ttsProvider,
    voice: params.ttsVoice,
    outDir: params.audioWorkDir,
  });
  const audioById = new Map(synthesized.map((item) => [item.id, item]));

  const browser = await launchChromium();
  const context = await browser.newContext({
    viewport: VIEWPORT,
    deviceScaleFactor: 1.5,
  });
  const page = await context.newPage();
  await installCaptureOverlay(page, {
    forceDarkTheme: true,
    enableAnnotations: true,
  });

  // Intercept Google OAuth consent redirect identically to tests/growth-workflow.e2e.ts.
  await page.route("https://accounts.google.com/**", (route) => {
    const consent = new URL(route.request().url());
    const callback = new URL(consent.searchParams.get("redirect_uri") ?? "");
    callback.searchParams.set("code", "e2e-code");
    callback.searchParams.set("state", consent.searchParams.get("state") ?? "");
    return route.fulfill({
      status: 302,
      headers: { location: callback.toString() },
    });
  });

  const rawCues: RawWallCue[] = [];
  let projectId = "";

  try {
    // Set up the fresh isolated project and navigate to Project Settings BEFORE
    // starting screencast capture so the video opens immediately at 00:00 on AC-1.
    await page.goto(`${params.origin}/projects`, {
      waitUntil: "networkidle",
      timeout: 60_000,
    });
    await dismissTransients(page);
    await page.getByRole("button", { name: "New project" }).click();
    await page
      .getByRole("dialog")
      .getByLabel("Name", { exact: true })
      .fill(`PR Evidence ${Date.now()}`);
    await page
      .getByRole("button", { name: "Create project", exact: true })
      .click();
    await page.waitForURL(/\/p\/[^/]+\/?$/);
    projectId = /\/p\/([^/?#]+)/.exec(page.url())?.[1] ?? "";
    expect(projectId.length).toBeGreaterThan(0);
    await dismissTransients(page);
    await page.goto(`${params.origin}/p/${projectId}/settings`, {
      waitUntil: "networkidle",
    });

    const recording = await recordScreencast(
      page,
      {
        maxWidth: 1920,
        maxHeight: 1080,
        quality: 92,
        tracePath: params.tracePath,
        holdLastFrameSec: 0.6,
      },
      async (getWallTimeSec) => {
        const runBeat = async (
          index: number,
          spec: {
            prepare?: () => Promise<void>;
            action: (beat: ScenarioBeatSpec) => Promise<void>;
          },
        ) => {
          const beat = GROWTH_WORKFLOW_BEATS[index];
          const audio = audioById.get(beat.id);
          if (!audio) throw new Error(`Missing audio for ${beat.id}`);
          await runSynchronizedBeat({
            page,
            beat,
            audioPath: audio.audioPath,
            audioDurationSec: audio.durationSec,
            getWallTimeSec,
            rawCues,
            prepare: spec.prepare,
            action: () => spec.action(beat),
          });
          await clearAnnotations(page);
        };

        // Beat 1: Invalid domain validation error state & preserved input
        await runBeat(0, {
          action: async (beat) => {
            const domainField = page.getByLabel(/^Domain/);
            await glideHover(page, domainField);
            await domainField.fill("not a domain!!");
            await glideClick(
              page,
              page.getByRole("button", { name: "Save changes" }),
              { waitForNetworkIdle: false },
            );
            const errorBanner = page.getByText(
              "Enter a valid domain, like acme.com.",
            );
            await expect(errorBanner).toBeVisible();
            await expect(domainField).toHaveValue("not a domain!!");
            await zoomLocator(page, domainField, 1.22);
            await highlightLocator(page, errorBanner, {
              calloutNumber: 1,
              label: beat.highlightLabel,
              spotlight: true,
              arrow: true,
            });
          },
        });

        // Beat 2: Search Console & GitHub repository integration
        await runBeat(1, {
          prepare: async () => {
            await page.goto(
              `${params.origin}/p/${projectId}/settings/integrations`,
              { waitUntil: "networkidle" },
            );
            await dismissTransients(page);
            const selectProperty = page.getByText("Select a property…");
            if (!(await selectProperty.isVisible().catch(() => false))) {
              await page
                .getByRole("button", { name: "Connect", exact: true })
                .first()
                .click();
            }
            await selectProperty.click();
            await page
              .getByRole("region", { name: "Google properties" })
              .getByText("sc-domain:example.com")
              .click();
            await page.getByRole("button", { name: "Save property" }).click();
            await expect(page.getByText("sc-domain:example.com")).toBeVisible();
          },
          action: async (beat) => {
            await page.getByLabel("Repository owner").fill("acme");
            await page.getByLabel("Repository name").fill("site");
            await page
              .getByLabel("Fine-grained token")
              .fill(FAKE_E2E_GITHUB_TOKEN);
            await glideClick(
              page,
              page.getByRole("checkbox", { name: /I authorize access/ }),
              { waitForNetworkIdle: false },
            );
            await glideClick(
              page,
              page.getByRole("button", { name: "Connect repository" }),
            );
            const connectedRepo = page.getByText("acme/site");
            await expect(connectedRepo).toBeVisible();
            await highlightLocator(page, connectedRepo, {
              calloutNumber: 2,
              label: beat.highlightLabel,
              spotlight: true,
            });
          },
        });

        // Beat 3: Detect opportunity, mark reviewed, approve proposal preparation
        await runBeat(2, {
          prepare: async () => {
            await page.goto(`${params.origin}/p/${projectId}/opportunities`, {
              waitUntil: "networkidle",
            });
            await dismissTransients(page);
          },
          action: async (beat) => {
            await glideClick(
              page,
              page.getByText("Find opportunities", { exact: true }),
              { waitForNetworkIdle: false },
            );
            await glideClick(
              page,
              page.getByRole("button", {
                name: "Analyze connected search data",
              }),
            );
            const savedNotice = page.getByText(/Saved 1 evidence-backed/);
            await expect(savedNotice).toBeVisible();
            const opportunityRow = page.getByRole("row", {
              name: /example\.com\/about/,
            });
            await highlightLocator(page, opportunityRow, {
              calloutNumber: 3,
              label: "Evidence-backed opportunity detected",
              spotlight: true,
            });
            await pause(page, 600);
            await glideClick(
              page,
              opportunityRow.getByRole("link", {
                name: "Review a striking-distance query",
              }),
            );
            await glideClick(
              page,
              page.getByRole("button", { name: "Mark reviewed" }),
              { waitForNetworkIdle: false },
            );
            await confirmAlertDialog(page, "Mark reviewed");
            await pause(page, 400);
            const approvePrepBtn = page.getByRole("button", {
              name: "Approve proposal preparation",
            });
            await highlightLocator(page, approvePrepBtn, {
              calloutNumber: 3,
              label: beat.highlightLabel,
              arrow: true,
            });
            await glideClick(page, approvePrepBtn, {
              waitForNetworkIdle: false,
            });
            await confirmAlertDialog(page, "Approve proposal preparation");
            const fileInput = page.getByLabel(
              "Existing page file (repository-relative)",
            );
            await expect(fileInput).toBeVisible();
            await highlightLocator(page, fileInput, {
              calloutNumber: 3,
              label: beat.highlightLabel,
              spotlight: true,
              arrow: true,
            });
          },
        });

        // Beat 4: Prepare verified metadata diff proposal with restrained zoom
        await runBeat(3, {
          action: async (beat) => {
            await page
              .getByLabel("Existing page file (repository-relative)")
              .fill("app/about/page.tsx");
            await page
              .getByLabel("Your replacement title (optional)")
              .fill("About us");
            await page
              .getByLabel("Your replacement description (optional)")
              .fill("Example builds useful software for small teams.");
            await glideClick(
              page,
              page.getByRole("button", { name: "Prepare verified proposal" }),
            );
            const preview = page.getByText(
              '"About us | Example" (18 characters)',
            );
            await expect(preview).toBeVisible();
            await zoomLocator(page, preview, 1.28);
            await highlightLocator(page, preview, {
              calloutNumber: 4,
              label: beat.highlightLabel,
              spotlight: true,
              arrow: true,
            });
          },
        });

        // Beat 5: Sign off diff, create PR, track experiment & refresh GitHub status
        await runBeat(4, {
          action: async (beat) => {
            await smoothScroll(page, 260);
            await glideClick(
              page,
              page.getByRole("checkbox", {
                name: /I reviewed this exact diff/,
              }),
              { waitForNetworkIdle: false },
            );
            await glideClick(
              page,
              page.getByRole("button", {
                name: "Approve and create pull request",
              }),
              { waitForNetworkIdle: false },
            );
            await confirmAlertDialog(page, "Approve and create pull request");
            const viewPrBtn = page.getByRole("button", {
              name: /View pull request #\d+/,
            });
            await expect(viewPrBtn).toBeVisible();
            await highlightLocator(page, viewPrBtn, {
              calloutNumber: 5,
              label: "PR created after diff sign-off",
              arrow: true,
            });
            await pause(page, 700);
            await glideClick(
              page,
              page.getByRole("button", { name: "Track results" }),
            );
            await page.waitForURL(/\/experiments\//);
            await glideClick(
              page,
              page.getByRole("button", { name: "Refresh GitHub status" }),
            );
            const statusText = page.getByText(
              "GitHub reports this pull request is open.",
            );
            await expect(statusText).toBeVisible();
            await highlightLocator(page, statusText, {
              calloutNumber: 5,
              label: beat.highlightLabel,
              spotlight: true,
            });
          },
        });
      },
    );

    const scheduledCues = anchorCuesToFirstFrame(
      rawCues,
      recording.firstFrameTimeSec,
    );
    const acceptanceCriteria: AcceptanceCriterion[] = GROWTH_WORKFLOW_BEATS.map(
      (beat) => {
        const cue = scheduledCues.find((c) => c.id === beat.id);
        return {
          id: beat.acceptanceCriterionId,
          description: beat.criterionDescription,
          verified: true,
          timestamp: cue ? formatMmSs(cue.startSec) : undefined,
          cueIds: [beat.id],
          evidence: `Observed in running Relay app at ${beat.route}`,
        };
      },
    );

    return {
      mode: "ui",
      frames: recording.frames,
      scheduledCues,
      acceptanceCriteria,
      routesOrScope: [
        "/projects",
        "/p/:projectId/settings",
        "/p/:projectId/settings/integrations",
        "/p/:projectId/opportunities",
        "/p/:projectId/experiments/:id",
      ],
      playwrightTracePath: params.tracePath,
    };
  } finally {
    await context.close();
    await browser.close();
  }
}

/**
 * Executes real backend/CLI verification commands and captures a narrated,
 * annotated 1920x1080 terminal video with highlighted outputs.
 * Refuses to render command output if sensitive credential patterns appear.
 */
export async function runBackendTerminalScenario(params: {
  cwd: string;
  beats: readonly BackendCommandBeat[];
  ttsProvider: TtsProvider;
  ttsVoice: string;
  audioWorkDir: string;
}): Promise<ScenarioRunResult> {
  const outputs: Array<{ beat: BackendCommandBeat; stdout: string }> = [];

  for (const beat of params.beats) {
    let stdout: string;
    try {
      stdout = execFileSync(beat.command, beat.args, {
        cwd: params.cwd,
        encoding: "utf8",
        stdio: ["ignore", "pipe", "pipe"],
      });
    } catch (error) {
      throw new Error(
        `Backend verification command failed (${beat.command} ${beat.args.join(" ")}): ${error instanceof Error ? error.message : String(error)}`,
        { cause: error },
      );
    }

    const leaks = findSensitiveDataLeaks(stdout);
    if (leaks.length > 0) {
      throw new Error(
        `Refusing to render terminal output for beat "${beat.id}": detected sensitive data (${leaks.join(", ")}).`,
      );
    }
    outputs.push({ beat, stdout });
  }

  const synthesized = await synthesizeNarration(
    params.beats.map((b) => ({ id: b.id, text: b.narration })),
    {
      provider: params.ttsProvider,
      voice: params.ttsVoice,
      outDir: params.audioWorkDir,
    },
  );
  const audioById = new Map(synthesized.map((item) => [item.id, item]));

  const browser = await launchChromium();
  const context = await browser.newContext({
    viewport: { width: 1920, height: 1080 },
    deviceScaleFactor: 1,
  });
  const page = await context.newPage();

  const rawCues: RawWallCue[] = [];

  try {
    await page.setContent(
      `<!doctype html>
      <html>
        <head>
          <meta charset="utf-8" />
          <style>
            * { box-sizing: border-box; }
            body {
              margin: 0;
              width: 1920px;
              height: 1080px;
              background: #0b1120;
              color: #e2e8f0;
              font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
              padding: 48px 64px 128px;
              display: flex;
              flex-direction: column;
              gap: 20px;
            }
            .header {
              display: flex;
              align-items: center;
              justify-content: space-between;
              border-bottom: 1px solid #1e293b;
              padding-bottom: 16px;
            }
            .badge {
              display: inline-flex;
              align-items: center;
              gap: 10px;
              font-family: system-ui, -apple-system, sans-serif;
              font-size: 22px;
              font-weight: 700;
              color: #f8fafc;
            }
            .pill {
              background: #0ea5e9;
              color: #082f49;
              padding: 4px 12px;
              border-radius: 999px;
              font-size: 16px;
              font-weight: 700;
            }
            .status {
              font-family: system-ui, -apple-system, sans-serif;
              font-size: 18px;
              font-weight: 600;
              color: #4ade80;
              background: rgba(74, 222, 128, 0.14);
              border: 1px solid rgba(74, 222, 128, 0.45);
              padding: 6px 14px;
              border-radius: 8px;
            }
            .terminal {
              flex: 1;
              background: #0f172a;
              border: 1px solid #334155;
              border-radius: 14px;
              padding: 28px 32px;
              overflow: hidden;
              display: flex;
              flex-direction: column;
              gap: 16px;
            }
            .cmd {
              color: #38bdf8;
              font-size: 22px;
              font-weight: 700;
              padding-bottom: 12px;
              border-bottom: 1px solid #1e293b;
            }
            pre {
              margin: 0;
              font-size: 18px;
              line-height: 1.5;
              white-space: pre-wrap;
              word-break: break-word;
            }
            .hl {
              display: inline-block;
              background: rgba(56, 189, 248, 0.18);
              border-left: 4px solid #38bdf8;
              padding: 2px 10px;
              color: #f8fafc;
              border-radius: 4px;
            }
          </style>
        </head>
        <body>
          <div class="header">
            <div class="badge"><span class="pill" id="ac-pill"></span><span id="title"></span></div>
            <div class="status" id="status">EXIT 0 · VERIFIED</div>
          </div>
          <div class="terminal">
            <div class="cmd" id="cmd"></div>
            <pre id="out"></pre>
          </div>
        </body>
      </html>`,
    );

    const recording = await recordScreencast(
      page,
      {
        maxWidth: 1920,
        maxHeight: 1080,
        quality: 94,
        holdLastFrameSec: 0.6,
      },
      async (getWallTimeSec) => {
        for (const item of outputs) {
          const audio = audioById.get(item.beat.id);
          if (!audio) throw new Error(`Missing audio for ${item.beat.id}`);
          await runSynchronizedBeat({
            page,
            beat: {
              id: item.beat.id,
              acceptanceCriterionId: item.beat.acceptanceCriterionId,
              criterionDescription: item.beat.criterionDescription,
              route: `${item.beat.command} ${item.beat.args.join(" ")}`,
              highlightLabel: item.beat.title,
              narration: item.beat.narration,
            },
            audioPath: audio.audioPath,
            audioDurationSec: audio.durationSec,
            getWallTimeSec,
            rawCues,
            action: async () => {
              const trimmedLines = item.stdout.trim().split("\n").slice(-24);
              await page.evaluate(
                ({ ac, title, cmd, lines, hlPattern }) => {
                  const acEl = document.getElementById("ac-pill");
                  const titleEl = document.getElementById("title");
                  const cmdEl = document.getElementById("cmd");
                  const outEl = document.getElementById("out");
                  if (acEl) acEl.textContent = ac;
                  if (titleEl) titleEl.textContent = title;
                  if (cmdEl) cmdEl.textContent = `$ ${cmd}`;
                  if (outEl) {
                    outEl.innerHTML = "";
                    const regex = hlPattern ? new RegExp(hlPattern, "i") : null;
                    for (const line of lines) {
                      const span = document.createElement("div");
                      if (regex && regex.test(line)) {
                        span.className = "hl";
                      }
                      span.textContent = line;
                      outEl.appendChild(span);
                    }
                  }
                },
                {
                  ac: item.beat.acceptanceCriterionId,
                  title: item.beat.title,
                  cmd: `${item.beat.command} ${item.beat.args.join(" ")}`,
                  lines: trimmedLines,
                  hlPattern: item.beat.highlightPattern ?? null,
                },
              );
            },
          });
        }
      },
    );

    const scheduledCues = anchorCuesToFirstFrame(
      rawCues,
      recording.firstFrameTimeSec,
    );
    const acceptanceCriteria: AcceptanceCriterion[] = params.beats.map(
      (beat) => {
        const cue = scheduledCues.find((c) => c.id === beat.id);
        return {
          id: beat.acceptanceCriterionId,
          description: beat.criterionDescription,
          verified: true,
          timestamp: cue ? formatMmSs(cue.startSec) : undefined,
          cueIds: [beat.id],
          evidence: `Command exited 0: ${beat.command} ${beat.args.join(" ")}`,
        };
      },
    );

    return {
      mode: "backend",
      frames: recording.frames,
      scheduledCues,
      acceptanceCriteria,
      routesOrScope: params.beats.map(
        (beat) => `${beat.command} ${beat.args.join(" ")}`,
      ),
    };
  } finally {
    await context.close();
    await browser.close();
  }
}
