// Builds promo/shipyard-promo.html: one self-contained player (three.js from the CDN; the kit, sound kit,
// stroke font and the style are inlined unchanged).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (f) => {
  const s = fs.readFileSync(path.join(ROOT, f), 'utf8');
  if (/<\/script/i.test(s)) throw new Error(f + ' contains </script>');
  return s;
};
const libs = [['stage', 'lib/stage.js'], ['sound', 'lib/sound.js'], ['strokefont', 'lib/strokefont.js'], ['style', 'style.js']];

const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Shipyard: Blueprint Build</title>
<script type="importmap">{ "imports": { "three": "https://cdn.jsdelivr.net/npm/three@0.187.0/build/three.module.js" } }</script>
<style>
  * { box-sizing: border-box; }
  html, body { margin: 0; height: 100%; background: #05070c; color: #e8eefc; font: 14px system-ui, -apple-system, 'Segoe UI', sans-serif; overflow: hidden; }
  #stage { position: absolute; inset: 0 0 56px 0; display: grid; place-items: center; }
  canvas { display: block; background: #000; box-shadow: 0 10px 40px rgba(0,0,0,.6); }
  #bar { position: absolute; left: 0; right: 0; bottom: 0; height: 56px; display: flex; align-items: center; gap: 12px; padding: 0 16px; background: #0c1120; border-top: 1px solid #1c2540; }
  button, label.btn { background: #18213a; color: #e8eefc; border: 1px solid #2a3760; border-radius: 7px; padding: 6px 12px; font: inherit; cursor: pointer; white-space: nowrap; }
  button:hover, label.btn:hover { background: #223056; }
  #play { width: 44px; font-size: 16px; padding: 4px 0; }
  #scrub { flex: 1; accent-color: #4d86ff; }
  #time { font-family: ui-monospace, Consolas, monospace; min-width: 116px; text-align: right; color: #a9b6d8; }
  .tog { display: flex; align-items: center; gap: 6px; color: #a9b6d8; white-space: nowrap; }
  #vo { color: #7f8db3; max-width: 220px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  #drop { position: absolute; inset: 0; display: none; place-items: center; background: rgba(30,60,140,.55); font-size: 22px; border: 3px dashed #9cb8ff; z-index: 9; }
  #loading { position: absolute; inset: 0; display: grid; place-items: center; color: #7f8db3; }
  input[type=file] { display: none; }
</style>
</head>
<body>
<div id="stage"><canvas id="c" width="1920" height="1080"></canvas><div id="loading">Loading…</div></div>
<div id="bar">
  <button id="play" title="Play / pause (space)">▶</button>
  <input id="scrub" type="range" min="0" max="1" step="0.001" value="0">
  <span id="time">0.00 / 0.00</span>
  <label class="tog"><input id="snd" type="checkbox" checked> Sound</label>
  <label class="tog"><input id="loop" type="checkbox" checked> Loop</label>
  <label class="btn">Load voiceover<input id="file" type="file" accept="audio/*"></label>
  <span id="vo">no voiceover</span>
</div>
<div id="drop">Drop the voiceover audio file</div>
${libs.map(([id, f]) => `<script type="text/plain" id="lib-${id}">\n${read(f)}\n</script>`).join('\n')}
<script type="module">
  import * as THREE from 'three';
  window.THREE = THREE;
  for (const id of ['stage', 'sound', 'strokefont', 'style']) {          // run the classic scripts now that THREE is global
    const s = document.createElement('script'); s.textContent = document.getElementById('lib-' + id).textContent; document.head.appendChild(s);
  }
  const style = window.SHIPYARD_STYLE, DURATION = style.duration, FULL = style.render.samples, LIVE = 3;
  const canvas = document.getElementById('c');
  const S = await K.run(canvas, style, { samples: FULL });
  window.S = S; window.DURATION = DURATION; window.seek = (t) => S.seek(t);
  document.getElementById('loading').remove();

  // fit the 1920x1080 canvas to the window
  const stage = document.getElementById('stage');
  const fit = () => { const r = stage.getBoundingClientRect(), k = Math.min(r.width / 1920, r.height / 1080); canvas.style.width = 1920 * k + 'px'; canvas.style.height = 1080 * k + 'px'; };
  addEventListener('resize', fit); fit();

  const $ = (id) => document.getElementById(id);
  const playBtn = $('play'), scrub = $('scrub'), timeEl = $('time'), snd = $('snd'), loopEl = $('loop');
  let playing = false, t = 0, last = 0, audio = null, stopSound = null, dirty = true;

  const now = () => (audio ? audio.currentTime : t);
  const startSound = () => { stopFx(); if (snd.checked && playing) stopSound = SOUND.live((k) => style.sound(k), now(), { voiceover: true }); };
  const stopFx = () => { if (stopSound) { stopSound(); stopSound = null; } };
  const show = (time) => { scrub.value = time / DURATION; timeEl.textContent = time.toFixed(2) + ' / ' + DURATION.toFixed(2); };

  function play() {
    if (now() >= DURATION - 0.01) setTime(0);
    playing = true; playBtn.textContent = '❚❚'; last = performance.now();
    if (audio) audio.play();
    startSound();
  }
  function pause() {
    playing = false; playBtn.textContent = '▶';
    if (audio) audio.pause();
    stopFx(); dirty = true;                       // re-render the paused frame at full quality
  }
  function setTime(x) {
    x = Math.max(0, Math.min(DURATION, x));
    if (audio) audio.currentTime = Math.min(x, audio.duration || x); else t = x;
    stopFx(); if (playing) startSound();
    dirty = true; show(x);
  }

  playBtn.onclick = () => (playing ? pause() : play());
  addEventListener('keydown', (e) => { if (e.code === 'Space' && e.target.tagName !== 'INPUT') { e.preventDefault(); playBtn.click(); } });
  scrub.oninput = () => setTime(scrub.value * DURATION);
  snd.onchange = () => (snd.checked ? startSound() : stopFx());

  // the voiceover: once loaded, the audio element is the clock
  function loadAudio(file) {
    const wasPlaying = playing; if (playing) pause();
    if (audio) { audio.pause(); URL.revokeObjectURL(audio.src); }
    audio = new Audio(URL.createObjectURL(file)); audio.preload = 'auto';
    audio.addEventListener('loadedmetadata', () => { audio.currentTime = Math.min(t, audio.duration); dirty = true; if (wasPlaying) play(); });
    $('vo').textContent = '♪ ' + file.name;
  }
  $('file').onchange = (e) => e.target.files[0] && loadAudio(e.target.files[0]);
  const drop = $('drop');
  addEventListener('dragover', (e) => { e.preventDefault(); drop.style.display = 'grid'; });
  addEventListener('dragleave', (e) => { if (e.target === drop) drop.style.display = 'none'; });
  addEventListener('drop', (e) => { e.preventDefault(); drop.style.display = 'none'; const f = [...e.dataTransfer.files].find((x) => x.type.startsWith('audio') || /\\.(wav|mp3|m4a|ogg|flac)$/i.test(x.name)); if (f) loadAudio(f); });

  function frame(ms) {
    if (playing) {
      if (audio) {
        if (audio.ended || audio.currentTime >= DURATION) {
          if (loopEl.checked) { audio.currentTime = 0; audio.play(); startSound(); } else pause();
        }
      } else {
        t += (ms - last) / 1000;
        if (t >= DURATION) { if (loopEl.checked) { t = 0; startSound(); } else { t = DURATION; pause(); } }
      }
      last = ms;
      const x = Math.min(now(), DURATION);
      S.seek(x, LIVE); show(x);
    } else if (dirty) {
      dirty = false; const x = Math.min(now(), DURATION);
      S.seek(x, LIVE); show(x);
      setTimeout(() => { if (!playing && !dirty) S.seek(Math.min(now(), DURATION)); }, 60);   // then the full-quality still
    }
    requestAnimationFrame(frame);
  }
  show(0); requestAnimationFrame(frame);
  window.READY = true;
</script>
</body>
</html>
`;
const out = path.join(ROOT, 'shipyard-promo.html');
fs.writeFileSync(out, html);
console.log('wrote', out, (html.length / 1024).toFixed(0) + ' KB');
