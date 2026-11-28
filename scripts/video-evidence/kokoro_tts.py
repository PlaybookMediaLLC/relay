#!/usr/bin/env python3
"""Batch local TTS synthesis with Kokoro-ONNX.

Reads a JSON payload from stdin:
{
  "modelPath": "/path/to/kokoro-v1.0.int8.onnx",
  "voicesPath": "/path/to/voices-v1.0.bin",
  "resultPath": "/tmp/kokoro-results.json",
  "cues": [
    { "id": "cue-1", "text": "...", "outPath": "/tmp/cue-1.wav", "voice": "af_heart", "speed": 1.04 }
  ]
}

Writes a JSON array of synthesized cue metadata to `resultPath` (never relying on
stdout, so runtime/library warnings cannot corrupt structured output).
"""

import json
import sys
import soundfile as sf
from kokoro_onnx import Kokoro


def main() -> None:
    payload = json.load(sys.stdin)
    model_path = payload["modelPath"]
    voices_path = payload["voicesPath"]
    result_path = payload["resultPath"]
    cues = payload["cues"]

    kokoro = Kokoro(model_path, voices_path)
    results = []
    for cue in cues:
        samples, sample_rate = kokoro.create(
            cue["text"],
            voice=cue.get("voice", "af_heart"),
            speed=float(cue.get("speed", 1.04)),
            lang=cue.get("lang", "en-us"),
        )
        out_path = cue["outPath"]
        sf.write(out_path, samples, sample_rate)
        duration_sec = len(samples) / float(sample_rate)
        results.append(
            {
                "id": cue["id"],
                "outPath": out_path,
                "durationSec": round(duration_sec, 4),
                "sampleRate": int(sample_rate),
            }
        )

    with open(result_path, "w", encoding="utf-8") as handle:
        json.dump(results, handle)


if __name__ == "__main__":
    main()
