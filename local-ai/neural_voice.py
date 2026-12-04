"""Kokoro neural speech worker. Runs on CPU in an isolated environment."""
import argparse
import json
import os
from pathlib import Path
import numpy as np
import soundfile as sf

def main():
    p = argparse.ArgumentParser()
    p.add_argument("storyboard", type=Path)
    p.add_argument("--voice", default=os.environ.get("CYBERNEUM_VOICE", "af_heart"))
    p.add_argument("--speed", type=float, default=float(os.environ.get("CYBERNEUM_VOICE_SPEED", "0.96")))
    args = p.parse_args()
    if args.voice not in {"af_heart", "af_bella", "am_michael", "bf_emma", "bm_george"}:
        raise ValueError("Select a supported English voice")
    if not 0.8 <= args.speed <= 1.15:
        raise ValueError("Voice speed must be between 0.8 and 1.15")
    from kokoro import KPipeline
    import torch
    torch.set_num_threads(min(4, os.cpu_count() or 1))
    pipeline = KPipeline(lang_code=args.voice[0], device="cpu")
    rows = json.loads(args.storyboard.read_text(encoding="utf-8"))
    for i, row in enumerate(rows, 1):
        text = row["narration"]
        chunks = []
        for result in pipeline(text, voice=args.voice, speed=args.speed):
            _, _, audio = result
            if audio is None:
                continue
            if hasattr(audio, "detach"):
                audio = audio.detach().cpu().numpy()
            chunk = np.asarray(audio, dtype=np.float32).reshape(-1)
            if chunk.size:
                chunks.append(chunk)
        if not chunks:
            raise RuntimeError(f"No neural audio for scene {i}")
        pause = np.zeros(3600, dtype=np.float32)
        parts = [np.zeros(2400,dtype=np.float32)]
        for j, chunk in enumerate(chunks):
            if j:
                parts.append(pause)
            parts.append(chunk)
        parts.append(np.zeros(4800,dtype=np.float32))
        audio = np.concatenate(parts)
        if not np.isfinite(audio).all() or np.max(np.abs(audio)) < 1e-5:
            raise RuntimeError("Invalid neural audio")
        active = audio[np.abs(audio) > 0.003]
        rms = float(np.sqrt(np.mean(active ** 2))) if active.size else 0
        gain = min(4.0, 0.10/max(rms,1e-6), 0.85/max(float(np.max(np.abs(audio))),1e-6))
        audio *= gain
        path = args.storyboard.parent / f"voice_{i}.wav"
        sf.write(path, audio, 24000, subtype="PCM_16")
        print(f"Neural voice {args.voice}: scene {i}, {len(audio)/24000:.2f}s", flush=True)
    (args.storyboard.parent/"voice_settings.json").write_text(json.dumps({"engine":"Kokoro","voice":args.voice,"speed":args.speed,"device":"cpu"},indent=2),encoding="utf-8")
if __name__ == "__main__":
    main()
