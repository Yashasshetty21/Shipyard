"""Word-level timestamps for promo/out/voice.wav with faster-whisper, checked against the script.

Run with the faster-whisper environment:
    %USERPROFILE%\\.faceless-shorts\\venv\\Scripts\\python.exe promo\\words.py
Writes promo/out/words.json and promo/out/voice.srt, and reports any line where the take doesn't match the script.
"""
import json
import os
import re
from difflib import SequenceMatcher

from faster_whisper import WhisperModel

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "out")
lines = json.load(open(os.path.join(OUT, "lines.json")))["lines"]

# decode with ffmpeg to 16 kHz mono float samples (sidesteps PyAV version issues)
import subprocess
import numpy as np
pcm = subprocess.run(["ffmpeg", "-v", "error", "-i", os.path.join(OUT, "voice.wav"), "-ac", "1", "-ar", "16000", "-f", "f32le", "-"],
                     capture_output=True, check=True).stdout
audio = np.frombuffer(pcm, dtype=np.float32)

model = WhisperModel("small.en", device="cpu", compute_type="int8")
segs, _ = model.transcribe(audio, word_timestamps=True, beam_size=5, vad_filter=False,
                           initial_prompt=" ".join(l["text"] for l in lines))
words = [{"w": w.word.strip(), "start": round(w.start, 3), "end": round(w.end, 3)} for s in segs for w in s.words]

norm = lambda s: re.sub(r"[^a-z0-9 ]", "", s.lower().replace("-", " ")).split()
ok = True
for l in lines:
    got = [w for w in words if l["start"] - 0.25 <= (w["start"] + w["end"]) / 2 <= l["end"] + 0.25]
    l["words"] = got
    want, heard = norm(l["text"]), norm(" ".join(w["w"] for w in got))
    score = SequenceMatcher(None, want, heard).ratio()
    flag = "OK " if score > 0.9 else "!! "
    ok &= score > 0.9
    print(f"{flag}{l['id']:7s} {l['start']:6.2f}-{l['end']:6.2f}  match {score:.2f}  heard: {' '.join(w['w'] for w in got)}")

json.dump({"lines": lines, "words": words}, open(os.path.join(OUT, "words.json"), "w"), indent=2)

def ts(t):
    h, r = divmod(t, 3600); m, s = divmod(r, 60)
    return f"{int(h):02d}:{int(m):02d}:{int(s):02d},{int(round((s % 1) * 1000)):03d}"

with open(os.path.join(OUT, "voice.srt"), "w", encoding="utf-8") as f:
    for i, l in enumerate(lines, 1):
        f.write(f"{i}\n{ts(l['start'])} --> {ts(l['end'])}\n{l['text']}\n\n")
print("ALL LINES MATCH" if ok else "SOME LINES NEED A NEW TAKE")
