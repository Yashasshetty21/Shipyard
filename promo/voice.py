"""Generate the promo voiceover with Chatterbox, one line at a time, joined with set pauses.

Run with the Chatterbox environment:
    %USERPROFILE%\\.faceless-shorts\\cbvenv\\Scripts\\python.exe promo\\voice.py
Writes promo/out/voice.wav and promo/out/lines.json (start/end of every line).
"""
import json
import os
import sys

import numpy as np
import soundfile as sf
import torch
import librosa

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "out")
os.makedirs(OUT, exist_ok=True)

script = json.load(open(os.path.join(HERE, "script.json"), encoding="utf-8"))
only = set(sys.argv[1:])  # optional: regenerate just these line ids

from chatterbox.tts import ChatterboxTTS  # noqa: E402

device = "cuda" if torch.cuda.is_available() else "cpu"
print(f"loading Chatterbox on {device}...", flush=True)
model = ChatterboxTTS.from_pretrained(device=device)
sr = model.sr
v = script["voice"]

LEAD_IN = 0.35  # a breath of silence before the first word
pieces, lines, t = [np.zeros(int(LEAD_IN * sr), dtype=np.float32)], [], LEAD_IN

for i, line in enumerate(script["lines"]):
    cache = os.path.join(OUT, f"line_{line['id']}.wav")
    if os.path.exists(cache) and only and line["id"] not in only:
        audio, _ = sf.read(cache, dtype="float32")
    else:
        torch.manual_seed(v["seed"] + i)  # same text + seed -> same take
        wav = model.generate(line["text"], exaggeration=v["exaggeration"], cfg_weight=v["cfg_weight"], temperature=v["temperature"])
        audio = wav.squeeze(0).cpu().numpy().astype(np.float32)
        audio, _ = librosa.effects.trim(audio, top_db=38)  # cut silence the model left at the ends
        fade = int(0.012 * sr)
        audio[:fade] *= np.linspace(0, 1, fade)
        audio[-fade:] *= np.linspace(1, 0, fade)
        sf.write(cache, audio, sr)
        print(f"  {line['id']}: {len(audio) / sr:.2f}s", flush=True)
    lines.append({"id": line["id"], "text": line["text"], "start": round(t, 3), "end": round(t + len(audio) / sr, 3)})
    pieces.append(audio)
    t += len(audio) / sr
    gap = line["pause"] if i < len(script["lines"]) - 1 else 0.6  # a little room after the last word
    pieces.append(np.zeros(int(gap * sr), dtype=np.float32))
    t += gap

voice = np.concatenate(pieces)
voice *= 0.89 / max(1e-6, np.abs(voice).max())  # peak at about -1 dBFS
sf.write(os.path.join(OUT, "voice.wav"), voice, sr)
json.dump({"sr": sr, "duration": round(len(voice) / sr, 3), "lines": lines}, open(os.path.join(OUT, "lines.json"), "w"), indent=2)
print(f"voice.wav: {len(voice) / sr:.2f}s", flush=True)
