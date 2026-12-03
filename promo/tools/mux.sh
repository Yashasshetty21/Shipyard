#!/usr/bin/env bash
# Encode the rendered frames and mix the voiceover over the effects (effects ducked under the voice).
#   bash promo/tools/mux.sh        (run from the repo root after cdp.mjs frames)
set -euo pipefail
OUT=promo/out
ffmpeg -v error -y -framerate 30 -i "$OUT/frames/f%05d.jpg" -c:v libx264 -preset slow -crf 16 -pix_fmt yuv420p -movflags +faststart "$OUT/video.mp4"
ffmpeg -v error -y -i "$OUT/video.mp4" -i "$OUT/voice.wav" -i "$OUT/frames/effects.wav" -filter_complex \
  "[1:a]loudnorm=I=-17:TP=-2,asplit=2[v1][v2];[2:a]loudnorm=I=-26:TP=-4:LRA=20[fx0];[fx0][v1]sidechaincompress=threshold=0.05:ratio=3:attack=10:release=250[fx];[v2][fx]amix=inputs=2:normalize=0,loudnorm=I=-16:TP=-1.5:LRA=11[a]" \
  -map 0:v -map "[a]" -c:v copy -c:a aac -b:a 160k -ar 48000 "$OUT/shipyard-promo.mp4"
echo "wrote $OUT/shipyard-promo.mp4"
