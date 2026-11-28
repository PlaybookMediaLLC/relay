import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import {
  probeMedia,
  runFfmpeg,
  writeFrameConcatFile,
  type ScreencastFrame,
} from "./capture-core";
import { formatMmSs, type NarrationCue, type VideoSpec } from "./schema";

const EVIDENCE_WIDTH = 1920;
const EVIDENCE_HEIGHT = 1080;
const EVIDENCE_FPS = 30;

export type ScheduledAudioCue = NarrationCue & {
  audioPath: string;
  highlightSec?: number;
};

type ComposedVideoResult = {
  video: VideoSpec;
  rawFootagePath: string;
  transcriptPath: string;
  captionsSrtPath: string;
  captionsVttPath: string;
  keyframesDir: string;
  keyframePaths: string[];
};

function formatSrtTimestamp(seconds: number): string {
  const totalMs = Math.round(Math.max(0, seconds) * 1000);
  const hrs = Math.floor(totalMs / 3_600_000);
  const mins = Math.floor((totalMs % 3_600_000) / 60_000);
  const secs = Math.floor((totalMs % 60_000) / 1000);
  const ms = totalMs % 1000;
  return `${String(hrs).padStart(2, "0")}:${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")},${String(ms).padStart(3, "0")}`;
}

function formatVttTimestamp(seconds: number): string {
  return formatSrtTimestamp(seconds).replace(",", ".");
}

function formatAssTimestamp(seconds: number): string {
  const totalCs = Math.round(Math.max(0, seconds) * 100);
  const hrs = Math.floor(totalCs / 360_000);
  const mins = Math.floor((totalCs % 360_000) / 6_000);
  const secs = Math.floor((totalCs % 6_000) / 100);
  const cs = totalCs % 100;
  return `${hrs}:${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}.${String(cs).padStart(2, "0")}`;
}

/** Wraps caption text cleanly so lower-third subtitles remain readable at 1920x1080. */
function wrapCaptionLines(text: string, maxCharsPerLine = 68): string[] {
  const words = text.trim().split(/\s+/);
  const lines: string[] = [];
  let current = "";

  for (const word of words) {
    if (!current) {
      current = word;
    } else if (current.length + 1 + word.length <= maxCharsPerLine) {
      current = `${current} ${word}`;
    } else {
      lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);
  return lines;
}

function escapeAssText(text: string): string {
  // Neutralize libass override tags and line-break/non-breaking escapes.
  return text
    .replaceAll("\\", "＼")
    .replaceAll("{", "\\{")
    .replaceAll("}", "\\}");
}

function buildSrt(cues: readonly NarrationCue[]): string {
  return cues
    .map((cue, index) => {
      const lines = wrapCaptionLines(cue.text, 64).join("\n");
      return `${index + 1}\n${formatSrtTimestamp(cue.startSec)} --> ${formatSrtTimestamp(cue.endSec)}\n${lines}\n`;
    })
    .join("\n");
}

function buildVtt(cues: readonly NarrationCue[]): string {
  const body = cues
    .map((cue) => {
      const lines = wrapCaptionLines(cue.text, 64).join("\n");
      return `${formatVttTimestamp(cue.startSec)} --> ${formatVttTimestamp(cue.endSec)}\n${lines}\n`;
    })
    .join("\n");
  return `WEBVTT\n\n${body}`;
}

function buildAss(cues: readonly NarrationCue[]): string {
  const header = [
    "[Script Info]",
    "ScriptType: v4.00+",
    `PlayResX: ${EVIDENCE_WIDTH}`,
    `PlayResY: ${EVIDENCE_HEIGHT}`,
    "WrapStyle: 2",
    "ScaledBorderAndShadow: yes",
    "",
    "[V4+ Styles]",
    "Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding",
    "Style: Caption,DejaVu Sans,30,&H00F8FAFC,&H000000FF,&H401A140F,&HC81A140F,0,0,0,0,100,100,0,0,3,10,0,2,80,80,34,1",
    "",
    "[Events]",
    "Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text",
  ].join("\n");

  const events = cues.map((cue) => {
    const wrapped = wrapCaptionLines(cue.text, 68)
      .map(escapeAssText)
      .join("\\N");
    return `Dialogue: 0,${formatAssTimestamp(cue.startSec)},${formatAssTimestamp(cue.endSec)},Caption,,0,0,0,,${wrapped}`;
  });

  return `${header}\n${events.join("\n")}\n`;
}

function buildTranscript(cues: readonly NarrationCue[]): string {
  return (
    cues
      .map((cue) => {
        const meta = [
          `[${formatMmSs(cue.startSec)} - ${formatMmSs(cue.endSec)}]`,
          cue.acceptanceCriterionId ? `(${cue.acceptanceCriterionId})` : "",
          cue.route ? `{${cue.route}}` : "",
        ]
          .filter(Boolean)
          .join(" ");
        return `${meta}\n${cue.text}\n`;
      })
      .join("\n") + "\n"
  );
}

async function computeSha256(filePath: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const hash = createHash("sha256");
    const stream = createReadStream(filePath);
    stream.on("data", (chunk) => hash.update(chunk));
    stream.on("end", () => resolve(hash.digest("hex")));
    stream.on("error", reject);
  });
}

/**
 * Composes synchronized H.264/AAC 1920x1080 30fps narrated MP4 evidence,
 * preserving raw footage, SRT/VTT captions, transcript, and inspection keyframes.
 */
export async function composeEvidenceVideo(params: {
  frames: readonly ScreencastFrame[];
  cues: readonly ScheduledAudioCue[];
  workDir: string;
  outDir: string;
}): Promise<ComposedVideoResult> {
  const { frames, cues, workDir, outDir } = params;
  await mkdir(outDir, { recursive: true });
  const keyframesDir = join(outDir, "keyframes");
  await mkdir(keyframesDir, { recursive: true });

  const { listFile, totalDurationSec } = await writeFrameConcatFile(
    frames,
    workDir,
  );

  // Ensure the final video covers the last spoken cue completely.
  const lastCueEnd = cues.reduce((max, cue) => Math.max(max, cue.endSec), 0);
  const targetDurationSec = Math.max(totalDurationSec, lastCueEnd + 0.5);

  const rawFootagePath = join(outDir, "raw-capture.mp4");
  const baseScaleFilter = `scale=${EVIDENCE_WIDTH}:${EVIDENCE_HEIGHT}:force_original_aspect_ratio=decrease:flags=lanczos,pad=${EVIDENCE_WIDTH}:${EVIDENCE_HEIGHT}:(ow-iw)/2:(oh-ih)/2:color=#0b1120,format=yuv420p`;

  // 1. Preserve unmodified raw video (no captions, no audio).
  runFfmpeg([
    "-y",
    "-f",
    "concat",
    "-safe",
    "0",
    "-i",
    listFile,
    "-vf",
    `${baseScaleFilter},tpad=stop_mode=clone:stop_duration=${Math.max(0.2, targetDurationSec - totalDurationSec + 0.25).toFixed(2)}`,
    "-r",
    String(EVIDENCE_FPS),
    "-t",
    targetDurationSec.toFixed(3),
    "-c:v",
    "libx264",
    "-preset",
    "fast",
    "-crf",
    "20",
    "-movflags",
    "+faststart",
    "-an",
    rawFootagePath,
  ]);

  // 2. Assemble synchronized master narration track at exact cue start offsets.
  const audioInputs: string[] = [
    "-f",
    "lavfi",
    "-t",
    targetDurationSec.toFixed(3),
    "-i",
    "anullsrc=r=48000:cl=stereo",
  ];
  const filterParts: string[] = [];
  const mixInputs: string[] = ["[0:a]"];

  for (const [index, cue] of cues.entries()) {
    audioInputs.push("-i", cue.audioPath);
    const inputIdx = index + 1;
    const delayMs = Math.max(0, Math.round(cue.startSec * 1000));
    const label = `[a${inputIdx}]`;
    filterParts.push(
      `[${inputIdx}:a]aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo,adelay=${delayMs}|${delayMs}${label}`,
    );
    mixInputs.push(label);
  }

  filterParts.push(
    `${mixInputs.join("")}amix=inputs=${mixInputs.length}:duration=first:dropout_transition=0:normalize=0,alimiter=limit=0.95[aout]`,
  );

  const masterAudioPath = join(workDir, "narration-master.wav");
  runFfmpeg([
    "-y",
    ...audioInputs,
    "-filter_complex",
    filterParts.join(";"),
    "-map",
    "[aout]",
    "-t",
    targetDurationSec.toFixed(3),
    "-c:a",
    "pcm_s16le",
    masterAudioPath,
  ]);

  // 3. Write transcript and synchronized captions (SRT, VTT, ASS).
  const transcriptPath = join(outDir, "transcript.txt");
  const captionsSrtPath = join(outDir, "captions.srt");
  const captionsVttPath = join(outDir, "captions.vtt");
  const captionsAssPath = join(workDir, "captions.ass");

  await writeFile(transcriptPath, buildTranscript(cues), "utf8");
  await writeFile(captionsSrtPath, buildSrt(cues), "utf8");
  await writeFile(captionsVttPath, buildVtt(cues), "utf8");
  await writeFile(captionsAssPath, buildAss(cues), "utf8");

  // 4. Mux video + burned-in ASS captions + AAC narration into final MP4.
  // Run with cwd=workDir and relative filename `ass=captions.ass` to avoid filter path escaping pitfalls.
  const finalVideoPath = join(outDir, "pr-evidence.mp4");

  runFfmpeg(
    [
      "-y",
      "-i",
      rawFootagePath,
      "-i",
      masterAudioPath,
      "-vf",
      "ass=captions.ass,format=yuv420p",
      "-r",
      String(EVIDENCE_FPS),
      "-c:v",
      "libx264",
      "-profile:v",
      "high",
      "-level",
      "4.1",
      "-preset",
      "medium",
      "-crf",
      "20",
      "-c:a",
      "aac",
      "-b:a",
      "128k",
      "-ar",
      "48000",
      "-ac",
      "2",
      "-movflags",
      "+faststart",
      "-shortest",
      finalVideoPath,
    ],
    { cwd: workDir },
  );

  // 5. Independently verify the encoded MP4 with ffprobe.
  const probe = probeMedia(finalVideoPath);
  if (probe.codecVideo !== "h264") {
    throw new Error(
      `Expected H.264 video stream, got ${String(probe.codecVideo)}.`,
    );
  }
  if (probe.codecAudio !== "aac") {
    throw new Error(
      `Expected AAC audio stream, got ${String(probe.codecAudio)}.`,
    );
  }
  if (probe.width !== EVIDENCE_WIDTH || probe.height !== EVIDENCE_HEIGHT) {
    throw new Error(
      `Expected ${EVIDENCE_WIDTH}x${EVIDENCE_HEIGHT}, got ${probe.width}x${probe.height}.`,
    );
  }
  if (probe.fps < 24) {
    throw new Error(`Expected frame rate >= 24 fps, got ${probe.fps}.`);
  }
  if (probe.durationSeconds <= 0) {
    throw new Error("Encoded video has zero duration.");
  }

  // 6. Extract representative keyframes at the highlighted verification moment of each cue.
  const keyframePaths: string[] = [];
  for (const [index, cue] of cues.entries()) {
    const sampleTime = Math.min(
      Math.max(0.1, cue.highlightSec ?? cue.endSec - 0.8),
      Math.max(0.1, probe.durationSeconds - 0.1),
    );
    const framePath = join(
      keyframesDir,
      `${String(index + 1).padStart(2, "0")}-${cue.id}.png`,
    );
    runFfmpeg([
      "-y",
      "-ss",
      sampleTime.toFixed(3),
      "-i",
      finalVideoPath,
      "-frames:v",
      "1",
      framePath,
    ]);
    keyframePaths.push(framePath);
  }

  const sha256 = await computeSha256(finalVideoPath);

  return {
    video: {
      path: finalVideoPath,
      codecVideo: "h264",
      codecAudio: "aac",
      width: probe.width,
      height: probe.height,
      fps: Math.round(probe.fps),
      durationSeconds: probe.durationSeconds,
      sha256,
    },
    rawFootagePath,
    transcriptPath,
    captionsSrtPath,
    captionsVttPath,
    keyframesDir,
    keyframePaths,
  };
}
