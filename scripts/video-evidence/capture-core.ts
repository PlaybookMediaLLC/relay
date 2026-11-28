import { execFileSync } from "node:child_process";
import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import process from "node:process";
import {
  chromium,
  type Browser,
  type Locator,
  type Page,
} from "@playwright/test";
import { z } from "zod";

export type ScreencastFrame = {
  data: string;
  time: number;
};

type HighlightRect = {
  x: number;
  y: number;
  width: number;
  height: number;
};

export type HighlightOptions = {
  label?: string;
  calloutNumber?: number;
  spotlight?: boolean;
  arrow?: boolean;
  padding?: number;
};

type RelayEvidenceOverlayApi = {
  highlight: (rect: HighlightRect, opts: HighlightOptions) => void;
  clearHighlight: () => void;
  zoom: (cx: number, cy: number, scale: number) => void;
  resetZoom: () => void;
  clearAll: () => void;
};

declare global {
  interface Window {
    __relayEvidence?: RelayEvidenceOverlayApi;
  }
}

type ScreencastOptions = {
  maxWidth: number;
  maxHeight: number;
  quality?: number;
  tracePath?: string;
  holdLastFrameSec?: number;
};

type MediaProbe = {
  codecVideo: string | null;
  codecAudio: string | null;
  width: number;
  height: number;
  fps: number;
  durationSeconds: number;
};

const ffprobeStreamSchema = z.object({
  codec_type: z.string().optional(),
  codec_name: z.string().optional(),
  width: z.number().optional(),
  height: z.number().optional(),
  avg_frame_rate: z.string().optional(),
  r_frame_rate: z.string().optional(),
});

const ffprobeOutputSchema = z.object({
  streams: z.array(ffprobeStreamSchema).default([]),
  format: z
    .object({
      duration: z.string().optional(),
    })
    .optional(),
});

/** Launches Chromium. Uses PLAYWRIGHT_CHANNEL when set, or system Chrome with bundled fallback. */
export async function launchChromium(options?: {
  preferBundled?: boolean;
}): Promise<Browser> {
  const configured = process.env.PLAYWRIGHT_CHANNEL;
  if (configured === "chromium" || (options?.preferBundled && !configured)) {
    try {
      return await chromium.launch();
    } catch {
      return chromium.launch({ channel: "chrome" });
    }
  }
  const preferredChannel = configured ?? "chrome";
  try {
    return await chromium.launch({ channel: preferredChannel });
  } catch {
    return chromium.launch();
  }
}

export type ScreencastRecording = {
  frames: ScreencastFrame[];
  firstFrameTimeSec: number;
};

/**
 * Records Chrome's CDP screencast (JPEG frames with monotonic timestamps) while `act` runs.
 * Anchors elapsed timestamps to the real first frame so audio cues stay synced to t=0.
 */
export async function recordScreencast(
  page: Page,
  options: ScreencastOptions,
  act: (getWallTimeSec: () => number) => Promise<void>,
): Promise<ScreencastRecording> {
  const context = page.context();
  if (options.tracePath) {
    await context.tracing.start({
      screenshots: true,
      snapshots: true,
      sources: false,
    });
  }

  const cdp = await context.newCDPSession(page);
  const frames: ScreencastFrame[] = [];
  let actFailed = false;

  cdp.on("Page.screencastFrame", ({ data, metadata, sessionId }) => {
    const frameTime = metadata.timestamp ?? Date.now() / 1000;
    frames.push({ data, time: frameTime });
    void cdp.send("Page.screencastFrameAck", { sessionId }).catch(() => {});
  });

  try {
    await cdp.send("Page.startScreencast", {
      format: "jpeg",
      quality: options.quality ?? 92,
      maxWidth: options.maxWidth,
      maxHeight: options.maxHeight,
    });
    // Wait briefly so at least one initial frame is captured before beat 1 begins.
    const waitDeadline = Date.now() + 500;
    while (frames.length === 0 && Date.now() < waitDeadline) {
      await page.waitForTimeout(30);
    }
    await act(() => Date.now() / 1000);
  } catch (error) {
    actFailed = true;
    throw error;
  } finally {
    await cdp.send("Page.stopScreencast").catch(() => {});
    await cdp.detach().catch(() => {});
    if (options.tracePath) {
      if (actFailed) {
        await context.tracing.stop({ path: options.tracePath }).catch(() => {});
      } else {
        await context.tracing.stop({ path: options.tracePath });
      }
    }
  }

  const firstFrameTimeSec = frames[0]?.time ?? Date.now() / 1000;
  const last = frames.at(-1);
  if (last) {
    frames.push({
      data: last.data,
      time: last.time + (options.holdLastFrameSec ?? 0.5),
    });
  }
  return { frames, firstFrameTimeSec };
}

/**
 * Writes screencast frames and a concat demuxer list using relative filenames
 * and drift-free cumulative timestamps matching wall-clock frame times.
 */
export async function writeFrameConcatFile(
  frames: readonly ScreencastFrame[],
  dir: string,
): Promise<{
  listFile: string;
  totalDurationSec: number;
  firstFramePath: string;
}> {
  if (frames.length === 0) {
    throw new Error("No screencast frames were captured.");
  }

  // Coalesce sub-4ms frame bursts while keeping the first and final frames intact,
  // so total encoded duration matches (last.time - first.time) without cumulative drift.
  const kept: ScreencastFrame[] = [frames[0]];
  for (let i = 1; i < frames.length; i += 1) {
    const candidate = frames[i];
    const prev = kept[kept.length - 1];
    const isLast = i === frames.length - 1;
    if (isLast || candidate.time - prev.time >= 0.004) {
      kept.push(candidate);
    }
  }

  const list: string[] = [];
  let totalDurationSec = 0;

  for (const [index, frame] of kept.entries()) {
    const filename = `${String(index).padStart(5, "0")}.jpg`;
    await writeFile(join(dir, filename), Buffer.from(frame.data, "base64"));
    const next = kept[index + 1];
    list.push(`file '${filename}'`);
    if (next) {
      const duration = Math.max(0.004, next.time - frame.time);
      totalDurationSec += duration;
      list.push(`duration ${duration.toFixed(4)}`);
    }
  }
  const listFile = join(dir, "frames.txt");
  await writeFile(listFile, `${list.join("\n")}\n`);

  return {
    listFile,
    totalDurationSec,
    firstFramePath: join(dir, "00000.jpg"),
  };
}

export function runTool(
  tool: string,
  args: readonly string[],
  options?: { input?: string; captureStdout?: boolean; cwd?: string },
): string {
  try {
    const result = execFileSync(tool, [...args], {
      cwd: options?.cwd,
      input: options?.input,
      encoding: "utf8",
      stdio: options?.captureStdout
        ? ["pipe", "pipe", "pipe"]
        : ["pipe", "ignore", "inherit"],
    });
    return typeof result === "string" ? result : "";
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "ENOENT") {
      throw new Error(
        `${tool} not found. Install required media tools (e.g. apt-get install ffmpeg webp).`,
        { cause: error },
      );
    }
    throw error;
  }
}

export function runFfmpeg(
  args: readonly string[],
  options?: { cwd?: string },
): void {
  runTool("ffmpeg", ["-hide_banner", "-loglevel", "error", ...args], options);
}

function parseFrameRate(raw: string | undefined): number {
  if (!raw) return 0;
  const parts = raw.split("/");
  if (parts.length === 2) {
    const num = Number(parts[0]);
    const den = Number(parts[1]);
    if (Number.isFinite(num) && Number.isFinite(den) && den > 0 && num > 0) {
      return Math.round((num / den) * 100) / 100;
    }
    return 0;
  }
  const parsed = Number(raw);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
}

/** Inspects a media file via ffprobe to verify codecs, resolution, fps, and duration. */
export function probeMedia(filePath: string): MediaProbe {
  const stdout = runTool(
    "ffprobe",
    [
      "-v",
      "error",
      "-show_entries",
      "stream=codec_type,codec_name,width,height,avg_frame_rate,r_frame_rate:format=duration",
      "-of",
      "json",
      filePath,
    ],
    { captureStdout: true },
  );

  const parsed = ffprobeOutputSchema.parse(JSON.parse(stdout));
  const videoStream = parsed.streams.find((s) => s.codec_type === "video");
  const audioStream = parsed.streams.find((s) => s.codec_type === "audio");
  const duration = Number(parsed.format?.duration ?? 0);
  const avgFps = parseFrameRate(videoStream?.avg_frame_rate);
  const realFps = parseFrameRate(videoStream?.r_frame_rate);

  return {
    codecVideo: videoStream?.codec_name ?? null,
    codecAudio: audioStream?.codec_name ?? null,
    width: videoStream?.width ?? 0,
    height: videoStream?.height ?? 0,
    fps: avgFps > 0 ? avgFps : realFps,
    durationSeconds: Number.isFinite(duration)
      ? Math.round(duration * 100) / 100
      : 0,
  };
}

/** Glides the visible cursor to the middle of `target`. */
export async function glideHover(
  page: Page,
  target: Locator,
  options?: { steps?: number; scrollIntoView?: boolean },
): Promise<HighlightRect> {
  if (options?.scrollIntoView !== false) {
    await target.scrollIntoViewIfNeeded();
  }
  const box = await target.boundingBox();
  if (!box)
    throw new Error(`Element has no bounding box: ${target.toString()}`);
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, {
    steps: options?.steps ?? 24,
  });
  return box;
}

/** Glides to `target`, clicks (triggering the overlay's mousedown click ripple), and waits. */
export async function glideClick(
  page: Page,
  target: Locator,
  options?: {
    steps?: number;
    preClickPauseMs?: number;
    scrollIntoView?: boolean;
    waitForNetworkIdle?: boolean;
    settleAfter?: boolean;
    settleMs?: number;
  },
): Promise<void> {
  await glideHover(page, target, {
    steps: options?.steps ?? 24,
    scrollIntoView: options?.scrollIntoView,
  });
  await page.waitForTimeout(options?.preClickPauseMs ?? 200);
  await page.mouse.down();
  await page.mouse.up();
  if (options?.waitForNetworkIdle !== false) {
    await page.waitForLoadState("networkidle");
  }
  if (options?.settleAfter) {
    await dismissTransients(page, options.settleMs);
  }
}

/** Scrolls smoothly under the cursor, like a trackpad. */
export async function smoothScroll(
  page: Page,
  distance: number,
  steps = 20,
): Promise<void> {
  for (let step = 0; step < steps; step += 1) {
    await page.mouse.wheel(0, distance / steps);
    await page.waitForTimeout(16);
  }
}

export function pause(page: Page, ms: number): Promise<void> {
  return page.waitForTimeout(ms);
}

/** Dismiss transient setup prompts so the target workflow stays unobstructed. */
export async function dismissTransients(
  page: Page,
  initialDelayMs = 450,
): Promise<void> {
  await page.waitForTimeout(initialDelayMs);
  const dismiss = page.getByRole("button", { name: /^(Dismiss|Not now)$/ });
  if (await dismiss.count()) {
    await dismiss
      .first()
      .click()
      .catch(() => {});
    await page.waitForTimeout(Math.round(initialDelayMs * 0.65));
  }
}

/** Highlights a Playwright locator with a synchronized bounding box, optional spotlight, and callout. */
export async function highlightLocator(
  page: Page,
  target: Locator,
  options: HighlightOptions = {},
): Promise<void> {
  await target.scrollIntoViewIfNeeded();
  const box = await target.boundingBox();
  if (!box) {
    throw new Error(`Cannot highlight missing element: ${target.toString()}`);
  }
  const highlighted = await page.evaluate(
    ({ rect, opts }) => {
      if (!window.__relayEvidence) return false;
      window.__relayEvidence.highlight(rect, opts);
      return true;
    },
    { rect: box, opts: options },
  );
  if (!highlighted) {
    throw new Error(
      "Capture overlay API (window.__relayEvidence) is not mounted.",
    );
  }
}

/**
 * Smoothly zooms into a Playwright locator (restrained max 1.38x) and waits for
 * the CSS transition to finish so subsequent highlight bounding boxes align cleanly.
 */
export async function zoomLocator(
  page: Page,
  target: Locator,
  scale = 1.24,
): Promise<void> {
  await target.scrollIntoViewIfNeeded();
  const box = await target.boundingBox();
  if (!box) return;
  const clampedScale = Math.min(1.38, Math.max(1, scale));
  await page.evaluate(
    ({ cx, cy, s }) => {
      window.__relayEvidence?.zoom(cx, cy, s);
    },
    {
      cx: box.x + box.width / 2,
      cy: box.y + box.height / 2,
      s: clampedScale,
    },
  );
  await page.waitForTimeout(440);
}

/** Clears active bounding boxes, spotlights, and zooms, waiting for reset transition. */
export async function clearAnnotations(page: Page): Promise<void> {
  const wasZoomed = await page
    .evaluate(() => {
      const zoomed = Boolean(document.body?.style.transform);
      window.__relayEvidence?.clearAll();
      return zoomed;
    })
    .catch(() => false);
  if (wasZoomed) {
    await page.waitForTimeout(420);
  }
}

type DemoOverlayConfig = {
  forceDarkTheme?: boolean;
  enableAnnotations?: boolean;
};

/**
 * Installs the visible cursor (since CDP screencast does not capture the OS cursor)
 * and, when `enableAnnotations` is true, installs click indicators, element bounding
 * boxes, numbered callouts, arrows, spotlights, and restrained camera zoom helpers.
 *
 * Passed as a raw JS string (`{ content }`) so tsx/esbuild `--keep-names` helper
 * wrappers (`__name`) are never serialized into the browser context.
 */
export async function installCaptureOverlay(
  page: Page,
  config: DemoOverlayConfig,
): Promise<void> {
  const serializedConfig = JSON.stringify({
    forceDarkTheme: Boolean(config.forceDarkTheme),
    enableAnnotations: Boolean(config.enableAnnotations),
  });

  const content = `(() => {
    const opts = ${serializedConfig};
    if (opts.forceDarkTheme) {
      try {
        localStorage.setItem("theme-preference", "dark");
      } catch {}
    }

    function mount() {
      if (document.getElementById("__relay_capture_root")) return;

      const root = document.createElement("div");
      root.id = "__relay_capture_root";
      Object.assign(root.style, {
        position: "fixed",
        inset: "0",
        zIndex: "2147483646",
        pointerEvents: "none",
        overflow: "hidden",
      });

      const style = document.createElement("style");
      style.textContent =
        "@keyframes __relay_ripple { 0% { transform: translate(-50%, -50%) scale(0.35); opacity: 0.95; } 100% { transform: translate(-50%, -50%) scale(1.9); opacity: 0; } }" +
        "@keyframes __relay_box_in { 0% { opacity: 0; transform: scale(0.985); } 100% { opacity: 1; transform: scale(1); } }";
      if (document.head) document.head.appendChild(style);

      const cursor = document.createElement("div");
      cursor.innerHTML =
        '<svg width="24" height="24" viewBox="0 0 22 22"><path d="M4 2v16.5l4.3-4.1 3 6.6 2.7-1.2-3-6.5H17z" fill="#ffffff" stroke="#0f172a" stroke-width="1.5" stroke-linejoin="round"/></svg>';
      Object.assign(cursor.style, {
        position: "fixed",
        left: "0",
        top: "0",
        zIndex: "2147483647",
        pointerEvents: "none",
        transform: "translate(-60px, -60px)",
        filter: "drop-shadow(0 2px 3px rgb(0 0 0 / 0.45))",
      });
      root.appendChild(cursor);

      let highlightLayer = null;
      if (opts.enableAnnotations) {
        highlightLayer = document.createElement("div");
        Object.assign(highlightLayer.style, {
          position: "fixed",
          inset: "0",
          pointerEvents: "none",
        });
        root.appendChild(highlightLayer);
      }

      document.documentElement.appendChild(root);

      function ensureMounted() {
        if (!style.isConnected && document.head) {
          document.head.appendChild(style);
        }
        if (!root.isConnected) {
          document.documentElement.appendChild(root);
        }
      }

      function pulseClick(x, y) {
        if (!opts.enableAnnotations) return;
        ensureMounted();
        const ring = document.createElement("div");
        Object.assign(ring.style, {
          position: "fixed",
          left: x + "px",
          top: y + "px",
          width: "34px",
          height: "34px",
          borderRadius: "9999px",
          border: "3px solid #38bdf8",
          background: "rgba(56, 189, 248, 0.22)",
          pointerEvents: "none",
          zIndex: "2147483647",
          animation: "__relay_ripple 480ms cubic-bezier(0.22, 1, 0.36, 1) forwards",
        });
        root.appendChild(ring);
        setTimeout(() => ring.remove(), 520);
      }

      function clearHighlight() {
        if (highlightLayer) highlightLayer.innerHTML = "";
      }

      function highlight(rect, highlightOpts) {
        if (!highlightLayer) return;
        ensureMounted();
        const o = highlightOpts || {};
        highlightLayer.innerHTML = "";
        const pad = o.padding != null ? o.padding : 8;
        const left = Math.max(4, rect.x - pad);
        const top = Math.max(4, rect.y - pad);
        const width = Math.min(window.innerWidth - left - 4, rect.width + pad * 2);
        const height = Math.min(window.innerHeight - top - 4, rect.height + pad * 2);

        const box = document.createElement("div");
        Object.assign(box.style, {
          position: "fixed",
          left: left + "px",
          top: top + "px",
          width: width + "px",
          height: height + "px",
          border: "2.5px solid #38bdf8",
          borderRadius: "10px",
          boxShadow: o.spotlight
            ? "0 0 0 9999px rgba(2, 6, 23, 0.42), 0 0 0 4px rgba(56, 189, 248, 0.28)"
            : "0 0 0 4px rgba(56, 189, 248, 0.24)",
          animation: "__relay_box_in 220ms ease-out forwards",
        });
        highlightLayer.appendChild(box);

        if (o.label || o.calloutNumber !== undefined) {
          const placeAbove = top > 56;
          const badgeTop = placeAbove
            ? Math.max(8, top - 40)
            : Math.min(window.innerHeight - 130, top + height + 10);
          const badgeLeft = Math.min(
            Math.max(12, left),
            Math.max(12, window.innerWidth - 420),
          );

          const callout = document.createElement("div");
          Object.assign(callout.style, {
            position: "fixed",
            left: badgeLeft + "px",
            top: badgeTop + "px",
            display: "inline-flex",
            alignItems: "center",
            gap: "8px",
            padding: "6px 12px",
            borderRadius: "8px",
            background: "rgba(15, 23, 42, 0.96)",
            border: "1.5px solid rgba(56, 189, 248, 0.85)",
            color: "#f8fafc",
            fontFamily: "system-ui, -apple-system, sans-serif",
            fontSize: "13px",
            fontWeight: "600",
            letterSpacing: "0.01em",
            boxShadow: "0 6px 20px rgba(0, 0, 0, 0.45)",
          });

          if (o.calloutNumber !== undefined) {
            const num = document.createElement("span");
            num.textContent = String(o.calloutNumber);
            Object.assign(num.style, {
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              width: "20px",
              height: "20px",
              borderRadius: "9999px",
              background: "#38bdf8",
              color: "#0f172a",
              fontSize: "12px",
              fontWeight: "700",
            });
            callout.appendChild(num);
          }

          if (o.label) {
            const text = document.createElement("span");
            text.textContent = o.label;
            callout.appendChild(text);
          }

          if (o.arrow) {
            const arrow = document.createElement("span");
            arrow.textContent = placeAbove ? "↓" : "↑";
            Object.assign(arrow.style, {
              color: "#38bdf8",
              fontWeight: "700",
            });
            callout.appendChild(arrow);
          }

          highlightLayer.appendChild(callout);
        }
      }

      let resetTimer = null;
      function zoom(cx, cy, scale) {
        if (!opts.enableAnnotations || !document.body) return;
        if (resetTimer !== null) {
          clearTimeout(resetTimer);
          resetTimer = null;
        }
        const clampedX = Math.max(120, Math.min(window.innerWidth - 120, cx));
        const clampedY = Math.max(120, Math.min(window.innerHeight - 120, cy));
        document.body.style.transition =
          "transform 400ms cubic-bezier(0.22, 1, 0.36, 1)";
        document.body.style.transformOrigin = clampedX + "px " + clampedY + "px";
        document.body.style.transform = "scale(" + scale + ")";
      }

      function resetZoom() {
        if (!document.body || !document.body.style.transform) return;
        document.body.style.transition =
          "transform 360ms cubic-bezier(0.22, 1, 0.36, 1)";
        document.body.style.transform = "scale(1)";
        resetTimer = window.setTimeout(() => {
          if (document.body) {
            document.body.style.transform = "";
            document.body.style.transition = "";
            document.body.style.transformOrigin = "";
          }
          resetTimer = null;
        }, 380);
      }

      function clearAll() {
        clearHighlight();
        resetZoom();
      }

      window.__relayEvidence = {
        highlight,
        clearHighlight,
        zoom,
        resetZoom,
        clearAll,
      };

      addEventListener(
        "mousemove",
        (event) => {
          ensureMounted();
          cursor.style.transform =
            "translate(" + (event.clientX - 4) + "px, " + (event.clientY - 2) + "px)";
        },
        true,
      );
      if (opts.enableAnnotations) {
        addEventListener(
          "mousedown",
          (event) => {
            pulseClick(event.clientX, event.clientY);
          },
          true,
        );
      }
    }

    if (document.readyState === "loading") {
      addEventListener("DOMContentLoaded", mount, { once: true });
    } else {
      mount();
    }
  })();`;

  await page.addInitScript({ content });
}
