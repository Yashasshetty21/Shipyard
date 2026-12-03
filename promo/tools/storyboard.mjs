// Builds promo/storyboard/storyboard.html: one panel per beat, stills embedded so the page is a single file.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../storyboard');
const img = (i) => 'data:image/jpeg;base64,' + fs.readFileSync(path.join(DIR, `still_${i}.jpg`)).toString('base64');

const panels = [
  { n: 1, name: 'The graveyard', t: '0.35 – 4.25 s', still: '3.95 s',
    say: 'Every developer has a graveyard of side projects. Built on a weekend… and never shipped.',
    text: ['SIDE PROJECTS', 'NEVER SHIPPED'],
    moves: 'Opens on the blueprint sheet: title block, construction grid and three hull plans that were begun and abandoned (dashed, unfinished). SIDE PROJECTS is plotted letter by letter on "side projects"; a NEVER SHIPPED stamp lands across the sketches on "never".',
    camera: 'Straight above the sheet, long lens, drifting in slightly.',
    sound: 'Pen scratch as the lettering is plotted · stamp thud on "never".' },
  { n: 2, name: 'Drawing the shipyard', t: '5.05 – 9.41 s', still: '9.2 s',
    say: 'So I drew a shipyard. Code goes in one end, and a live app comes out the other.',
    text: ['CODE IN', 'LIVE APP OUT'],
    moves: 'The stamp lifts away. The pen plots the yard in pen order: quay, water hatching, rails, build shed, crane, three piers, lamp posts. The yard rises out of its own plan, which stays printed on the sheet. CODE IN is plotted on "code"; one ship is drawn and rises on "live app", and its lamp lights on "out".',
    camera: 'Pulls back to take in the whole yard, then tips over from the plan view to about 45°.',
    sound: 'Plotter pen with a servo chirp between parts · whoosh as the sheet tips · a click as each part rises · lamp click + soft ding.' },
  { n: 3, name: 'Push → build → launch', t: '10.11 – 15.63 s', still: '15.4 s',
    say: 'You push your code. Shipyard reads it, builds it, and launches it at its own address, in about eight seconds.',
    text: ['① OWN URL', 'LIVE IN 8 S'],
    moves: 'A code crate pops onto the rails on "push" and rolls into the shed (seen through its walls as dashed hidden lines). A build bar fills segment by segment on the shed wall during "reads it, builds it". On "launches" a new ship is drawn and rises at berth 1; its lamp lights on "address". Note 1 peels off the sheet, turns to the lens and is tied to the ship; the 8 lands on "eight".',
    camera: 'Drifts left to the shed, then back to berth 1, settling at about 33°.',
    sound: 'Pop · rolling crate · soft thud · 12 build ticks · riser as the ship launches · lamp click + ding · tock on the 8.' },
  { n: 4, name: 'No visitors: sleep', t: '16.43 – 19.9 s', still: '19.6 s',
    say: 'No visitors? The app goes to sleep and uses no memory at all.',
    text: ['② SLEEPS AT 0 MB'],
    moves: 'Note 1 is cleared away. On "sleep" berth 2\'s lamp goes out and its ship sinks back down into its flat plan: an app that isn\'t running is just a drawing. The 0 lands on "no memory".',
    camera: 'Travels right along the quay to berth 2.',
    sound: 'Paper peel · lamp click off · a slow falling tone as the ship settles · tock on the 0.' },
  { n: 5, name: 'A visitor: wake', t: '20.0 – 21.93 s', still: '21.9 s',
    say: 'The next visitor wakes it in under a second.',
    text: ['WAKES IN 0.8 S'],
    moves: 'A small dinghy (the visitor) glides in to the berth on "visitor". On "wakes" the ship springs back up out of its plan with a little overshoot and the lamp relights. The 0.8 lands on "under".',
    camera: 'Holds on berth 2, slow drift in.',
    sound: 'Water swish · spring-up blip · lamp click + ding · tock on 0.8.' },
  { n: 6, name: 'A broken build, healed', t: '22.73 – 27.73 s', still: '26.3 s (just before the fix)',
    say: 'And when a build breaks, AI reads the logs and your code, finds the bug, and fixes it in one click.',
    text: ['③ AI FIX', 'ONE CLICK', '⚠ !'],
    moves: 'Note 2 is cleared. A third ship (red hull) is drawn and rises, and on "breaks" its deck house is knocked askew; a draughtsman\'s revision cloud and a warning triangle are drawn around it. Note 3 AI FIX peels off on "AI"; its leader lands on the deck house on "bug". On "fixes" the deck house snaps back into place, the cloud is erased, and the lamp lights on "click" as ONE CLICK is plotted.',
    camera: 'Travels on to berth 3; the still shows the moment before the fix.',
    sound: 'Error buzz + glitch on "breaks" · pen for the cloud · paper peel · pop on "bug" · snap on "fixes" · eraser · lamp click + success chime.' },
  { n: 7, name: 'Every one of them, live', t: '28.63 – 32.7 s', still: '32.4 s (final frame)',
    say: 'Your side projects. One laptop. Every one of them, live.',
    text: ['1 LAPTOP', 'ALL LIVE'],
    moves: 'Note 3 is cleared. On "laptop" the hatched section plane climbs through the whole yard and leaves real material under it: oak piers, white and red steel hulls, plaster, slate roof, rust crane, deep blue water, with the white linework left as a faint ghost. On "live" all three lamps flare. The last second holds on the lit, solid yard.',
    camera: 'Pulls back over the whole yard, then keeps drifting in until the last frame.',
    sound: 'Whoosh · rising filtered noise and tone with the section plane · soft thud as it closes · sparkle + ding on "live".' },
];

const assumptions = [
  '"About eight seconds": measured deploy time of the small Node test app in this session (8.0 s). Bigger apps with more dependencies take longer.',
  '"Under a second": measured wake-up of a sleeping Node test app (about 0.8 s), so the note says 0.8 S.',
  '"0 MB": a sleeping app\'s process is stopped, so the app itself uses no memory. Shipyard\'s own small server keeps running.',
  '"Own address": each app gets its own subdomain (name.localhost locally, or name.apps.yourdomain on a server); shown as OWN URL.',
  'The shipyard, crane, ships and dinghy are a metaphor: ships are apps, the build shed is the build step, a lit lamp means the app is live, the dinghy is a visitor.',
  '"One laptop" is shown as a label only; no laptop is drawn.',
  'Sound follows the kit\'s voiceover mode: effects sit under the narration, minor sounds at about 60%, no ambience bed or music.',
];

const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Shipyard promo · storyboard</title>
<style>
  :root { --bg:#0b1020; --card:#121a30; --line:#243155; --ink:#eef3ff; --muted:#93a1c4; --blue:#3f7bff; }
  * { box-sizing: border-box; }
  body { margin:0; background:var(--bg); color:var(--ink); font:15px/1.55 system-ui,-apple-system,'Segoe UI',sans-serif; }
  header { padding:36px 40px 20px; max-width:1500px; margin:0 auto; }
  h1 { margin:0 0 6px; font-size:26px; letter-spacing:-.01em; }
  header p { margin:0; color:var(--muted); }
  .meta { display:flex; gap:10px; flex-wrap:wrap; margin-top:14px; }
  .chip { border:1px solid var(--line); border-radius:99px; padding:3px 12px; font-size:13px; color:var(--muted); }
  main { max-width:1500px; margin:0 auto; padding:10px 40px 40px; display:grid; grid-template-columns:repeat(auto-fill,minmax(620px,1fr)); gap:22px; }
  .panel { background:var(--card); border:1px solid var(--line); border-radius:12px; overflow:hidden; }
  .panel img { display:block; width:100%; aspect-ratio:16/9; object-fit:cover; background:#000; }
  .body { padding:16px 18px 18px; }
  .top { display:flex; align-items:baseline; justify-content:space-between; gap:12px; margin-bottom:8px; }
  .top h2 { margin:0; font-size:17px; } .num { color:var(--blue); margin-right:8px; }
  .time { font-family:ui-monospace,Consolas,monospace; font-size:13px; color:var(--muted); white-space:nowrap; }
  .say { color:var(--muted); font-style:italic; margin:0 0 12px; }
  .row { display:grid; grid-template-columns:110px 1fr; gap:10px; padding:7px 0; border-top:1px solid var(--line); }
  .row b { font-size:12px; text-transform:uppercase; letter-spacing:.06em; color:var(--muted); font-weight:600; padding-top:2px; }
  .tags { display:flex; gap:6px; flex-wrap:wrap; }
  .tag { font-family:ui-monospace,Consolas,monospace; font-size:12.5px; background:#1d2a4d; border:1px solid #2e3f6e; border-radius:5px; padding:1px 8px; }
  section.notes { max-width:1500px; margin:0 auto; padding:0 40px 56px; }
  section.notes h2 { font-size:18px; } section.notes li { color:var(--muted); margin:6px 0; }
</style></head><body>
<header>
  <h1>Shipyard promo: storyboard</h1>
  <p>Blueprint Build style · three.js · timed to the Chatterbox voiceover. Each still is rendered with the STAGE kit at 16 samples from the actual scene.</p>
  <div class="meta"><span class="chip">32.7 s</span><span class="chip">1920×1080 · 30 fps</span><span class="chip">7 beats</span><span class="chip">voiceover: promo/out/voice.wav</span></div>
</header>
<main>
${panels.map((p) => `<article class="panel">
  <img src="${img(p.n)}" alt="Beat ${p.n}: ${esc(p.name)}">
  <div class="body">
    <div class="top"><h2><span class="num">${p.n}</span>${esc(p.name)}</h2><span class="time">${p.t} · still at ${esc(p.still)}</span></div>
    <p class="say">“${esc(p.say)}”</p>
    <div class="row"><b>On screen</b><div class="tags">${p.text.map((t) => `<span class="tag">${esc(t)}</span>`).join('')}</div></div>
    <div class="row"><b>What moves</b><div>${esc(p.moves)}</div></div>
    <div class="row"><b>Camera</b><div>${esc(p.camera)}</div></div>
    <div class="row"><b>Sound</b><div>${esc(p.sound)}</div></div>
  </div>
</article>`).join('\n')}
</main>
<section class="notes">
  <h2>Facts and numbers I assumed</h2>
  <ul>${assumptions.map((a) => `<li>${esc(a)}</li>`).join('')}</ul>
</section>
</body></html>`;
fs.writeFileSync(path.join(DIR, 'storyboard.html'), html);
console.log('storyboard.html', (html.length / 1024).toFixed(0), 'KB');
