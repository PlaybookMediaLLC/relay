/**
 * Record the product walkthrough video the landing page plays in its hero.
 *
 * The marketing page shows the real app, not drawings, so re-record whenever
 * the UI it shows changes.
 *
 *   pnpm db:migrate:local      # once
 *   pnpm seed:marketing        # opportunities, Search Console, saved keywords
 *   pnpm seed:rank-tracking    # rank tracking history
 *   # AUTH_MODE=local_noauth, with any DATAFORSEO_API_KEY so the app does not
 *   # show its local-setup notices (the tour makes no DataForSEO calls):
 *   CLOUDFLARE_INCLUDE_PROCESS_ENV=true DATAFORSEO_API_KEY=placeholder pnpm dev
 *   pnpm capture:product       # needs ffmpeg and cwebp (brew install ffmpeg webp)
 *
 * Writes app-demo.mp4 (H.264, for Safari), app-demo.webm (VP9) and the
 * app-demo.webp poster into src/public/product/. Commit the results.
 *
 * This marketing profile remains silent and looping; engineering PR
 * verification recordings use `pnpm devx:video-evidence` instead.
 */

import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import process from "node:process";
import type { Page } from "@playwright/test";
import { parseArgs } from "./cli-utils";
import {
  dismissTransients,
  glideClick,
  glideHover,
  installCaptureOverlay,
  launchChromium,
  pause,
  recordScreencast,
  runFfmpeg,
  runTool,
  smoothScroll,
  writeFrameConcatFile,
  type ScreencastFrame,
} from "./video-evidence/capture-core";

const OUT_DIR = "src/public/product";
const VIEWPORT = { width: 1360, height: 850 };
// Frames are captured at 2x and scaled to this width, sharp on retina at the
// size the hero renders the window.
const OUTPUT_WIDTH = 1920;

const MARKETING_HOVER = { steps: 28, scrollIntoView: false } as const;
const MARKETING_CLICK = {
  steps: 28,
  preClickPauseMs: 250,
  scrollIntoView: false,
  waitForNetworkIdle: true,
  settleAfter: true,
  settleMs: 600,
} as const;

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const origin = args.origin ?? "http://localhost:3001";
  await mkdir(OUT_DIR, { recursive: true });
  const frameDir = await mkdtemp(join(tmpdir(), "relay-video-"));

  const browser = await launchChromium({ preferBundled: true });
  const page = await browser.newPage({
    viewport: VIEWPORT,
    deviceScaleFactor: 2,
  });
  await installCaptureOverlay(page, {
    forceDarkTheme: true,
    enableAnnotations: false,
  });

  try {
    await page.goto(`${origin}/app`, {
      waitUntil: "networkidle",
      timeout: 60_000,
    });
    await page.waitForTimeout(4000);
    const projectBase = page.url().replace(/\/$/, "");
    if (!projectBase.includes("/p/")) {
      throw new Error(
        `Expected to land on a project page, got ${page.url()}. Is the dev server running with AUTH_MODE=local_noauth?`,
      );
    }
    await page.goto(`${projectBase}/opportunities`, {
      waitUntil: "networkidle",
    });
    await dismissTransients(page, 600);
    // Start where the tour ends, so the first and last frames match.
    await page.mouse.move(VIEWPORT.width - 40, VIEWPORT.height - 40);

    const { frames } = await recordScreencast(
      page,
      {
        maxWidth: VIEWPORT.width * 2,
        maxHeight: VIEWPORT.height * 2,
        quality: 92,
      },
      () => walkthrough(page),
    );
    console.log(`Captured ${frames.length} frames`);
    await encodeMarketingProfile(frames, frameDir);
  } finally {
    await browser.close();
    await rm(frameDir, { recursive: true, force: true });
  }

  console.log("\nDone. Review the video, then commit src/public/product/.");
}

/** The scripted tour. It ends on the page it starts on, so the video loops. */
async function walkthrough(page: Page) {
  await pause(page, 1200);
  await glideHover(page, page.getByRole("row").nth(1), MARKETING_HOVER);
  await pause(page, 900);
  await smoothScroll(page, 360, 24);
  await pause(page, 700);
  await smoothScroll(page, -360, 24);

  await glideClick(
    page,
    page.getByRole("link", { name: "Rank Tracking" }),
    MARKETING_CLICK,
  );
  await pause(page, 1500);
  await glideClick(
    page,
    page.getByRole("link", { name: /^Open / }).first(),
    MARKETING_CLICK,
  );
  await pause(page, 2600);
  await smoothScroll(page, 420, 24);
  await glideHover(page, page.getByRole("row").nth(2), MARKETING_HOVER);
  await pause(page, 1000);
  await smoothScroll(page, -420, 24);

  await glideClick(
    page,
    page.getByRole("link", { name: "Saved Keywords" }),
    MARKETING_CLICK,
  );
  await pause(page, 1200);
  await glideHover(page, page.getByRole("row").nth(3), MARKETING_HOVER);
  await pause(page, 900);
  await glideHover(page, page.getByRole("row").nth(6), MARKETING_HOVER);
  await pause(page, 900);

  await glideClick(
    page,
    page.getByRole("link", { name: "Opportunities" }),
    MARKETING_CLICK,
  );
  await page.mouse.move(VIEWPORT.width - 40, VIEWPORT.height - 40, {
    steps: 25,
  });
  await pause(page, 1500);
}

/** Writes the frames with their real durations, then encodes MP4, WebM and the poster. */
async function encodeMarketingProfile(frames: ScreencastFrame[], dir: string) {
  const { listFile, firstFramePath } = await writeFrameConcatFile(frames, dir);

  const input = ["-y", "-f", "concat", "-safe", "0", "-i", listFile];
  const scale = `scale=${OUTPUT_WIDTH}:-2:flags=lanczos,format=yuv420p`;
  runFfmpeg([
    ...input,
    "-vf",
    scale,
    "-r",
    "30",
    "-c:v",
    "libx264",
    "-preset",
    "slow",
    "-crf",
    "21",
    "-movflags",
    "+faststart",
    "-an",
    `${OUT_DIR}/app-demo.mp4`,
  ]);
  runFfmpeg([
    ...input,
    "-vf",
    scale,
    "-r",
    "30",
    "-c:v",
    "libvpx-vp9",
    "-crf",
    "33",
    "-b:v",
    "0",
    "-row-mt",
    "1",
    "-an",
    `${OUT_DIR}/app-demo.webm`,
  ]);
  // The poster is the first frame, so the video starts without a jump.
  runTool("cwebp", [
    "-quiet",
    "-q",
    "82",
    "-resize",
    String(OUTPUT_WIDTH),
    "0",
    firstFramePath,
    "-o",
    `${OUT_DIR}/app-demo.webp`,
  ]);
  console.log(`Wrote ${OUT_DIR}/app-demo.{mp4,webm,webp}`);
}

await main();
