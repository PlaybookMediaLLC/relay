import { createHash } from "node:crypto";
import { createReadStream, existsSync } from "node:fs";
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";
import { z } from "zod";
import { probeMedia, runTool } from "./capture-core";
import { findSensitiveDataLeaks, type TtsProvider } from "./schema";

const KOKORO_MODEL_URL =
  "https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.0/kokoro-v1.0.int8.onnx";
const KOKORO_MODEL_SHA256 =
  "6e742170d309016e5891a994e1ce1559c702a2ccd0075e67ef7157974f6406cb";

const KOKORO_VOICES_URL =
  "https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.0/voices-v1.0.bin";
const KOKORO_VOICES_SHA256 =
  "bca610b8308e8d99f32e6fe4197e7ec01679264efed0cac9140fe9c29f1fbf7d";

const KOKORO_ONNX_SPEC = "kokoro-onnx==0.6.1";
const SOUNDFILE_SPEC = "soundfile==0.14.0";

const KOKORO_CACHE_DIR = join(
  homedir(),
  ".cache",
  "relay-video-evidence",
  "kokoro",
);
const KOKORO_SCRIPT_PATH = fileURLToPath(
  new URL("./kokoro_tts.py", import.meta.url),
);

export type TtsCueInput = {
  id: string;
  text: string;
};

type SynthesizedCue = {
  id: string;
  text: string;
  audioPath: string;
  durationSec: number;
};

type SynthesizeOptions = {
  provider: TtsProvider;
  voice?: string;
  outDir: string;
};

const kokoroOutputSchema = z.array(
  z.object({
    id: z.string().min(1),
    outPath: z.string().min(1),
    durationSec: z.number().positive(),
    sampleRate: z.number().int().positive(),
  }),
);

async function sha256File(filePath: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const hash = createHash("sha256");
    const stream = createReadStream(filePath);
    stream.on("data", (chunk) => hash.update(chunk));
    stream.on("end", () => resolve(hash.digest("hex")));
    stream.on("error", reject);
  });
}

async function ensureVerifiedAsset(params: {
  path: string;
  url: string;
  expectedSha256: string;
}): Promise<void> {
  if (existsSync(params.path)) {
    const actual = await sha256File(params.path);
    if (actual === params.expectedSha256) return;
    await rm(params.path, { force: true });
  }

  const tmpPath = `${params.path}.tmp.${process.pid}`;
  try {
    runTool("curl", ["-fsSL", "--max-time", "120", "-o", tmpPath, params.url]);
    const actual = await sha256File(tmpPath);
    if (actual !== params.expectedSha256) {
      throw new Error(
        `SHA-256 mismatch for ${params.url}: expected ${params.expectedSha256}, got ${actual}.`,
      );
    }
    await rename(tmpPath, params.path);
  } catch (error) {
    await rm(tmpPath, { force: true });
    throw error;
  }
}

async function ensureKokoroModels(): Promise<{
  modelPath: string;
  voicesPath: string;
}> {
  await mkdir(KOKORO_CACHE_DIR, { recursive: true });
  const modelPath = join(KOKORO_CACHE_DIR, "kokoro-v1.0.int8.onnx");
  const voicesPath = join(KOKORO_CACHE_DIR, "voices-v1.0.bin");

  await ensureVerifiedAsset({
    path: modelPath,
    url: KOKORO_MODEL_URL,
    expectedSha256: KOKORO_MODEL_SHA256,
  });
  await ensureVerifiedAsset({
    path: voicesPath,
    url: KOKORO_VOICES_URL,
    expectedSha256: KOKORO_VOICES_SHA256,
  });

  return { modelPath, voicesPath };
}

async function synthesizeWithKokoro(
  cues: readonly TtsCueInput[],
  options: SynthesizeOptions,
): Promise<SynthesizedCue[]> {
  const { modelPath, voicesPath } = await ensureKokoroModels();
  const voice = options.voice ?? defaultVoiceForProvider("kokoro");
  const resultPath = join(options.outDir, "kokoro-results.json");

  const payload = {
    modelPath,
    voicesPath,
    resultPath,
    cues: cues.map((cue) => ({
      id: cue.id,
      text: cue.text,
      outPath: join(options.outDir, `${cue.id}.wav`),
      voice,
      speed: 1.04,
      lang: "en-us",
    })),
  };

  runTool(
    "uv",
    [
      "run",
      "--with",
      KOKORO_ONNX_SPEC,
      "--with",
      SOUNDFILE_SPEC,
      "python3",
      KOKORO_SCRIPT_PATH,
    ],
    { input: JSON.stringify(payload) },
  );

  const parsed = kokoroOutputSchema.parse(
    JSON.parse(await readFile(resultPath, "utf8")),
  );
  const byId = new Map(parsed.map((item) => [item.id, item]));

  return cues.map((cue) => {
    const item = byId.get(cue.id);
    if (!item) {
      throw new Error(`Kokoro did not return audio for cue "${cue.id}".`);
    }
    return {
      id: cue.id,
      text: cue.text,
      audioPath: item.outPath,
      durationSec: item.durationSec,
    };
  });
}

async function synthesizeWithOpenAi(
  cues: readonly TtsCueInput[],
  options: SynthesizeOptions,
): Promise<SynthesizedCue[]> {
  const apiKey = process.env.OPENAI_API_KEY?.trim();
  if (!apiKey) {
    throw new Error(
      "OPENAI_API_KEY is required when --tts-provider openai is selected.",
    );
  }
  const voice = options.voice ?? defaultVoiceForProvider("openai");
  const model = process.env.PR_VIDEO_OPENAI_TTS_MODEL ?? "gpt-4o-mini-tts";
  const results: SynthesizedCue[] = [];

  for (const cue of cues) {
    const response = await fetch("https://api.openai.com/v1/audio/speech", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      signal: AbortSignal.timeout(60_000),
      body: JSON.stringify({
        model,
        voice,
        input: cue.text,
        response_format: "wav",
        speed: 1.0,
      }),
    });

    if (!response.ok) {
      const errorText = await response.text().catch(() => "");
      throw new Error(
        `OpenAI TTS failed (${response.status}): ${errorText.slice(0, 300)}`,
      );
    }

    const audioPath = join(options.outDir, `${cue.id}.wav`);
    const buffer = Buffer.from(await response.arrayBuffer());
    await writeFile(audioPath, buffer);
    const probe = probeMedia(audioPath);
    if (probe.durationSeconds <= 0) {
      throw new Error(`OpenAI TTS produced empty audio for cue "${cue.id}".`);
    }
    results.push({
      id: cue.id,
      text: cue.text,
      audioPath,
      durationSec: probe.durationSeconds,
    });
  }

  return results;
}

function synthesizeWithEspeak(
  cues: readonly TtsCueInput[],
  options: SynthesizeOptions,
): SynthesizedCue[] {
  const voice = options.voice ?? defaultVoiceForProvider("espeak-ng");

  return cues.map((cue) => {
    const audioPath = join(options.outDir, `${cue.id}.wav`);
    runTool("espeak-ng", [
      "-v",
      voice,
      "-s",
      "168",
      "-w",
      audioPath,
      "--",
      cue.text,
    ]);
    const probe = probeMedia(audioPath);
    if (probe.durationSeconds <= 0) {
      throw new Error(`espeak-ng produced empty audio for cue "${cue.id}".`);
    }
    return {
      id: cue.id,
      text: cue.text,
      audioPath,
      durationSec: probe.durationSeconds,
    };
  });
}

/**
 * Synthesizes narration segments before recording so every visual beat can
 * pace itself to the exact measured speech duration without drift.
 */
export async function synthesizeNarration(
  cues: readonly TtsCueInput[],
  options: SynthesizeOptions,
): Promise<SynthesizedCue[]> {
  if (cues.length === 0) {
    throw new Error("At least one narration cue is required.");
  }

  for (const cue of cues) {
    const leaks = findSensitiveDataLeaks(cue.text);
    if (leaks.length > 0) {
      throw new Error(
        `Refusing to synthesize cue "${cue.id}": detected sensitive data (${leaks.join(", ")}).`,
      );
    }
  }

  await mkdir(options.outDir, { recursive: true });

  switch (options.provider) {
    case "kokoro":
      return synthesizeWithKokoro(cues, options);
    case "openai":
      return synthesizeWithOpenAi(cues, options);
    case "espeak-ng":
      return synthesizeWithEspeak(cues, options);
  }
}

export function defaultVoiceForProvider(provider: TtsProvider): string {
  switch (provider) {
    case "kokoro":
      return "af_heart";
    case "openai":
      return "alloy";
    case "espeak-ng":
      return "en-us";
  }
}
