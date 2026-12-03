// Drive promo/render.html in headless Edge (GPU on) over the DevTools protocol.
//   node promo/tools/cdp.mjs stills <outDir> <t1,t2,...> [samples]
//   node promo/tools/cdp.mjs frames <outDir> [samples] [fps]   -> outDir/f00000.png ... and effects.wav
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const EDGE = process.env.EDGE || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const [, , mode, outDir, ...rest] = process.argv;
fs.mkdirSync(outDir, { recursive: true });

// static server for promo/
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.wav': 'audio/wav' };
const server = http.createServer((req, res) => {
  const f = path.join(ROOT, decodeURIComponent(new URL(req.url, 'http://x').pathname));
  if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'content-type': MIME[path.extname(f)] || 'application/octet-stream' });
  fs.createReadStream(f).pipe(res);
}).listen(0, '127.0.0.1');
await new Promise((r) => server.once('listening', r));
const PORT = server.address().port;

const DBG = 9300 + Math.floor(Math.random() * 400);
const profile = fs.mkdtempSync(path.join(process.env.TEMP || '/tmp', 'edge-'));
const edge = spawn(EDGE, ['--headless=new', `--remote-debugging-port=${DBG}`, `--user-data-dir=${profile}`, '--use-angle=d3d11', '--ignore-gpu-blocklist', '--force_high_performance_gpu',
  '--enable-gpu', '--disable-gpu-sandbox', '--no-first-run', '--window-size=1920,1080', '--force-device-scale-factor=1', 'about:blank'], { stdio: 'ignore' });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let target;
for (let i = 0; i < 60 && !target; i++) { try { target = (await (await fetch(`http://127.0.0.1:${DBG}/json/list`)).json()).find((t) => t.type === 'page'); } catch { await sleep(250); } }
const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((r) => ws.addEventListener('open', r));
let id = 0; const pending = new Map();
ws.addEventListener('message', (m) => { const d = JSON.parse(m.data); if (d.id && pending.has(d.id)) { pending.get(d.id)(d); pending.delete(d.id); } });
const send = (method, params = {}) => new Promise((r) => { const i = ++id; pending.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
const evaluate = async (expr) => {
  const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
  if (r.result?.exceptionDetails) throw new Error(JSON.stringify(r.result.exceptionDetails).slice(0, 800));
  return r.result?.result?.value;
};

const samples = mode === 'stills' ? Number(rest[1] || 16) : Number(rest[0] || 28);
await send('Runtime.enable');
const consoleErrors = [];
ws.addEventListener('message', (m) => { const d = JSON.parse(m.data); if (d.method === 'Runtime.exceptionThrown') consoleErrors.push(d.params.exceptionDetails?.exception?.description || d.params.exceptionDetails?.text); });
await send('Page.navigate', { url: `http://127.0.0.1:${PORT}/${mode === 'probe' ? 'shipyard-promo.html' : 'render.html'}?samples=${samples}` });
for (let i = 0; i < 240; i++) {
  const s = await evaluate('JSON.stringify({ ready: !!window.READY, err: window.ERR || null })').catch(() => '{}');
  const o = JSON.parse(s || '{}');
  if (o.err) { console.error('PAGE ERROR:', o.err); process.exit(1); }
  if (o.ready) break;
  await sleep(500);
}
console.log('GPU:', await evaluate('window.GPU'));

if (mode === 'probe') {   // the player: play for a while, scrub, toggle loop, and report
  const r = await evaluate(`(async () => {
    const wait = (ms) => new Promise((r) => setTimeout(r, ms)), el = (id) => document.getElementById(id);
    const out = { duration: window.DURATION };
    el('play').click(); await wait(1500); out.playing = el('play').textContent; out.timeAfterPlay = el('time').textContent;
    el('scrub').value = 31.9 / window.DURATION; el('scrub').oninput(); await wait(1800); out.afterLoopWrap = el('time').textContent;
    el('play').click(); await wait(300); out.paused = el('play').textContent;
    window.seek(15.4); out.seekOk = true;
    return JSON.stringify(out);
  })()`);
  console.log('player:', r);
  console.log('exceptions:', consoleErrors.length ? consoleErrors : 'none');
  ws.close(); edge.kill(); server.close(); process.exit(consoleErrors.length ? 1 : 0);
}
const save = (file, dataUrl) => fs.writeFileSync(file, Buffer.from(dataUrl.split(',')[1], 'base64'));
const t0 = Date.now();
if (mode === 'stills') {
  const times = rest[0].split(',').map(Number);
  for (const [i, t] of times.entries()) {
    save(path.join(outDir, `still_${i + 1}.png`), await evaluate(`window.grab(${t})`));
    console.log(`still ${i + 1} at ${t}s (${((Date.now() - t0) / 1000).toFixed(1)}s)`);
  }
} else if (mode === 'frames') {
  const fps = Number(rest[1] || 30), dur = await evaluate('window.DURATION'), n = Math.round(dur * fps);
  for (let f = 0; f < n; f++) {
    const file = path.join(outDir, `f${String(f).padStart(5, '0')}.jpg`);
    if (!fs.existsSync(file)) save(file, await evaluate(`window.grab(${f / fps}, 'image/jpeg', 0.95)`));
    if (f % 30 === 0) console.log(`frame ${f}/${n} (${((Date.now() - t0) / 1000).toFixed(0)}s)`);
  }
  // the effects track, rendered offline from the same score
  const wavB64 = await evaluate(`(async () => {
    const r = await SOUND.renderOffline((k) => window.style.sound(k), window.DURATION, 48000, { voiceover: true });
    const n = r.frames, buf = new ArrayBuffer(44 + n * 4), v = new DataView(buf); let o = 0;
    const s = (x) => { for (const c of x) v.setUint8(o++, c.charCodeAt(0)); };
    s('RIFF'); v.setUint32(o, 36 + n * 4, true); o += 4; s('WAVE'); s('fmt '); v.setUint32(o, 16, true); o += 4; v.setUint16(o, 1, true); o += 2; v.setUint16(o, 2, true); o += 2;
    v.setUint32(o, 48000, true); o += 4; v.setUint32(o, 48000 * 4, true); o += 4; v.setUint16(o, 4, true); o += 2; v.setUint16(o, 16, true); o += 2; s('data'); v.setUint32(o, n * 4, true); o += 4;
    for (let i = 0; i < n * 2; i++) { v.setInt16(o, Math.max(-1, Math.min(1, r.inter[i])) * 32767, true); o += 2; }
    let bin = ''; const u8 = new Uint8Array(buf); for (let i = 0; i < u8.length; i += 0x8000) bin += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000));
    return btoa(bin);
  })()`);
  fs.writeFileSync(path.join(outDir, 'effects.wav'), Buffer.from(wavB64, 'base64'));
  console.log('effects.wav written');
}
ws.close(); edge.kill(); server.close();
process.exit(0);
