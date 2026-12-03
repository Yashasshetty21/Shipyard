// The engine: clone -> detect -> build -> start -> health check -> swap traffic.
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import net from 'node:net';
import { spawn, spawnSync, execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { db, save } from './store.js';
import { DATA_DIR, PORT, SSH_TARGET, appUrl } from './config.js';
import { INTERNAL_TOKEN } from './auth.js';
import * as logs from './logs.js';
import { emitChange } from './events.js';
import * as ai from './ai.js';

const IS_WIN = process.platform === 'win32';
const BUILDS_DIR = path.join(DATA_DIR, 'builds');
const LOGS_DIR = path.join(DATA_DIR, 'logs');
const REPOS_DIR = path.join(DATA_DIR, 'repos');
const STATIC_SERVER = fileURLToPath(new URL('./static-server.js', import.meta.url));
const KEEP_BUILDS = 5; // successful builds kept on disk for instant rollback
const MAX_RESTARTS = 5;
const START_TIMEOUT = 90_000;
const RESERVED = new Set(['www', 'api', 'shipyard', 'admin']);

/** app name -> port of the live process. The proxy reads this. */
export const routes = new Map();
const procs = new Map(); // app name -> { child, port, deployId, startedAt, restarts, stopping }
const busy = new Set(); // apps with a deploy/restart in flight

// Scale-to-zero bookkeeping
const lastActive = new Map(); // app name -> timestamp of last proxied request
const openConns = new Map(); // app name -> in-flight requests + open websockets
const waking = new Map(); // app name -> promise of an in-progress wake
const DEFAULT_SLEEP = { enabled: true, idleMinutes: 10 };
const sleepCfg = (app) => ({ ...DEFAULT_SLEEP, ...app.sleep });

export class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const sys = (ch, msg) => logs.push(ch, msg, 'sys');

export const buildChannel = (name, id) => `build:${name}:${id}`;
export const runChannel = (name) => `run:${name}`;
export const buildLogFile = (name, id) => path.join(LOGS_DIR, name, `${id}.log`);
const repoPath = (name) => path.join(REPOS_DIR, `${name}.git`);

export function getApp(name) {
  const app = db.apps[name];
  if (!app) throw new HttpError(404, `No app named "${name}"`);
  return app;
}
const currentDeploy = (app) => app.deploys.find((d) => d.id === app.currentDeploy);

// ---------------------------------------------------------------- processes

function spawnSpec(spec, cwd, env) {
  const opts = { cwd, env, windowsHide: true, detached: !IS_WIN, stdio: ['ignore', 'pipe', 'pipe'] };
  return spec.shell
    ? spawn(spec.shell, { ...opts, shell: true })
    : spawn(spec.cmd, spec.args, opts);
}

function killTree(child, sync = false) {
  if (!child || child.exited) return;
  try {
    if (IS_WIN) {
      const args = ['/pid', String(child.pid), '/T', '/F'];
      sync
        ? spawnSync('taskkill', args, { windowsHide: true, stdio: 'ignore' })
        : spawn('taskkill', args, { windowsHide: true, stdio: 'ignore' });
    } else {
      process.kill(-child.pid, 'SIGTERM');
    }
  } catch { /* already gone */ }
}

function exec(cmd, args, opts = {}) {
  return new Promise((resolve, reject) =>
    execFile(cmd, args, { windowsHide: true, ...opts }, (err, out, stderr) =>
      err ? reject(new Error((stderr || err.message).trim())) : resolve(out.trim())));
}

function runStep(ch, label, spec, cwd, env) {
  return new Promise((resolve, reject) => {
    sys(ch, `$ ${label}`);
    const child = spawnSpec(spec, cwd, env);
    logs.pipe(ch, child.stdout, 'out');
    logs.pipe(ch, child.stderr, spec.cmd === 'git' ? 'out' : 'err'); // git writes progress to stderr
    child.on('error', reject);
    child.on('close', (code) =>
      code === 0 ? resolve() : reject(new Error(`"${label}" exited with code ${code}`)));
  });
}

function freePort() {
  return new Promise((resolve, reject) => {
    const s = net.createServer();
    s.unref();
    s.on('error', reject);
    s.listen(0, '127.0.0.1', () => {
      const { port } = s.address();
      s.close(() => resolve(port));
    });
  });
}

function canConnect(port) {
  return new Promise((resolve) => {
    const s = net.connect(port, '127.0.0.1');
    s.once('connect', () => { s.destroy(); resolve(true); });
    s.once('error', () => resolve(false));
    s.setTimeout(1000, () => { s.destroy(); resolve(false); });
  });
}

async function waitForPort(port, child) {
  const t0 = Date.now();
  while (Date.now() - t0 < START_TIMEOUT) {
    if (child.exited) throw new Error(`App exited (code ${child.exitCode}) before listening on port ${port}`);
    if (await canConnect(port)) return;
    await sleep(400);
  }
  throw new Error(`App didn't listen on port ${port} within ${START_TIMEOUT / 1000}s. Make sure it uses process.env.PORT`);
}

// ---------------------------------------------------------------- detection

function readProcfile(dir) {
  const f = path.join(dir, 'Procfile');
  if (!fs.existsSync(f)) return null;
  return fs.readFileSync(f, 'utf8').match(/^web:\s*(.+)$/m)?.[1].trim() ?? null;
}

/** Figure out how to build and run the code in `dir` (a mini buildpack). */
function detect(dir) {
  const has = (f) => fs.existsSync(path.join(dir, f));
  const web = readProcfile(dir);

  if (has('package.json')) {
    const pkg = JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8'));
    const install = has('package-lock.json') ? 'npm ci' : 'npm install';
    const steps = [{ label: install, spec: { shell: install } }];
    if (pkg.scripts?.build) steps.push({ label: 'npm run build', spec: { shell: 'npm run build' } });
    const start = web ? { shell: web }
      : pkg.scripts?.start ? { shell: 'npm start' }
      : { cmd: process.execPath, args: [pkg.main || 'index.js'] };
    return { kind: 'node', steps, start };
  }

  if (has('requirements.txt') || has('pyproject.toml')) {
    const py = IS_WIN ? 'python' : 'python3';
    const steps = [{ label: `${py} -m venv .venv`, spec: { shell: `${py} -m venv .venv` } }];
    const pip = has('requirements.txt') ? 'pip install -r requirements.txt' : 'pip install .';
    steps.push({ label: pip, spec: { shell: `python -m ${pip}` } });
    const entry = ['app.py', 'main.py', 'server.py'].find(has);
    const start = web ? { shell: web } : entry ? { shell: `python ${entry}` } : null;
    if (!start) throw new Error('Python app needs a Procfile ("web: <command>") or an app.py / main.py');
    return { kind: 'python', steps, start, venv: true };
  }

  if (web) return { kind: 'procfile', steps: [], start: { shell: web } };
  if (has('index.html')) return { kind: 'static', steps: [], start: { cmd: process.execPath, args: [STATIC_SERVER, '.'] } };
  throw new Error('Could not detect the app type. Add a package.json, requirements.txt, Procfile or index.html.');
}

// Shipyard's own secrets must never leak into the apps it runs.
const PRIVATE_ENV = /^(SHIPYARD_|ANTHROPIC_|GEMINI_|GOOGLE_API_KEY$)/i;

function envFor(app, d, port) {
  const base = Object.fromEntries(Object.entries(process.env).filter(([k]) => !PRIVATE_ENV.test(k)));
  const env = { ...base, ...app.env, GIT_TERMINAL_PROMPT: '0' };
  delete env.PORT;
  if (d.venv) {
    const bin = path.join(d.dir, '.venv', IS_WIN ? 'Scripts' : 'bin');
    const key = Object.keys(env).find((k) => k.toUpperCase() === 'PATH') || 'PATH';
    env[key] = bin + path.delimiter + env[key];
    env.VIRTUAL_ENV = path.join(d.dir, '.venv');
  }
  if (port) env.PORT = String(port);
  return env;
}

// ---------------------------------------------------------------- lifecycle

/** Start the process for a built deploy and wait until it accepts connections. */
async function launch(app, d, ch) {
  const port = await freePort();
  const rc = runChannel(app.name);
  sys(rc, `--- starting ${d.id} (${d.commit || 'no commit'}) on port ${port} ---`);
  const unforward = ch === rc ? () => {} : logs.subscribe(rc, (e) => logs.push(ch, e.line, e.stream));
  sys(ch, `==> Starting app on port ${port}`);

  const child = spawnSpec(d.start, d.dir, envFor(app, d, port));
  logs.pipe(rc, child.stdout, 'out');
  logs.pipe(rc, child.stderr, 'err');
  const proc = { child, port, deployId: d.id, startedAt: Date.now(), restarts: 0, stopping: false };
  child.on('error', (e) => sys(rc, `!! ${e.message}`));
  child.on('exit', (code, signal) => {
    child.exited = true;
    onExit(app.name, proc, code, signal);
  });

  try {
    await waitForPort(port, child);
    sys(ch, '==> Health check passed');
    return proc;
  } catch (e) {
    proc.stopping = true;
    killTree(child);
    throw e;
  } finally {
    unforward();
  }
}

/** Point traffic at the new process, then stop the old one (zero downtime). */
function activate(app, d, proc) {
  const old = procs.get(app.name);
  procs.set(app.name, proc);
  routes.set(app.name, proc.port);
  if (old && old !== proc) { old.stopping = true; killTree(old.child); }
  for (const x of app.deploys) if (x.status === 'live' && x.id !== d.id) x.status = 'superseded';
  d.status = 'live';
  app.currentDeploy = d.id;
  app.status = 'running';
  save();
  emitChange(app.name);
}

function onExit(name, proc, code, signal) {
  if (procs.get(name) !== proc || proc.stopping) return; // replaced, stopped, or never went live
  procs.delete(name);
  routes.delete(name);
  const app = db.apps[name];
  if (!app) return;
  sys(runChannel(name), `!! App process exited (${code ?? signal})`);
  app.status = 'crashed';
  save();
  emitChange(name);
  const ranLongEnough = Date.now() - proc.startedAt > 60_000;
  scheduleRestart(name, ranLongEnough ? 1 : proc.restarts + 1);
}

function scheduleRestart(name, attempt) {
  const rc = runChannel(name);
  if (attempt > MAX_RESTARTS) {
    sys(rc, `!! Gave up after ${MAX_RESTARTS} restart attempts. Fix the app and redeploy.`);
    const app = db.apps[name];
    const d = app && currentDeploy(app);
    if (d) autoDiagnose(app, d);
    return;
  }
  const delay = 1000 * 2 ** (attempt - 1);
  sys(rc, `==> Restarting in ${delay / 1000}s (attempt ${attempt}/${MAX_RESTARTS})`);
  setTimeout(async () => {
    const app = db.apps[name];
    if (!app || app.status !== 'crashed' || procs.has(name) || busy.has(name)) return;
    const d = currentDeploy(app);
    if (!d) return;
    try {
      const p = await launch(app, d, rc);
      p.restarts = attempt;
      activate(app, d, p);
    } catch (e) {
      sys(rc, `!! ${e.message}`);
      scheduleRestart(name, attempt + 1);
    }
  }, delay);
}

// ---------------------------------------------------------------- scale to zero

/** The proxy calls this around every request / websocket so we know what's idle. */
export function trackConnection(name) {
  lastActive.set(name, Date.now());
  openConns.set(name, (openConns.get(name) || 0) + 1);
  let done = false;
  return () => {
    if (done) return;
    done = true;
    lastActive.set(name, Date.now());
    openConns.set(name, Math.max(0, (openConns.get(name) || 1) - 1));
  };
}

function sleepApp(app) {
  const p = procs.get(app.name);
  if (!p) return;
  p.stopping = true;
  killTree(p.child);
  procs.delete(app.name);
  routes.delete(app.name);
  app.status = 'sleeping';
  app.sleptAt = Date.now();
  sys(runChannel(app.name), `💤 No traffic for ${sleepCfg(app).idleMinutes} min. Sleeping (0 MB RAM). The next request wakes it.`);
  save();
  emitChange(app.name);
}

function checkIdle() {
  const now = Date.now();
  for (const app of Object.values(db.apps)) {
    const cfg = sleepCfg(app);
    const p = procs.get(app.name);
    if (!cfg.enabled || app.status !== 'running' || !p || busy.has(app.name)) continue;
    if ((openConns.get(app.name) || 0) > 0) continue;
    const last = Math.max(lastActive.get(app.name) || 0, p.startedAt);
    if (now - last >= cfg.idleMinutes * 60_000) sleepApp(app);
  }
}

export const isSleeping = (name) => db.apps[name]?.status === 'sleeping';

/** Start a sleeping app and resolve once it accepts traffic. Concurrent callers share one wake. */
export function wake(name) {
  if (routes.has(name)) return Promise.resolve();
  if (waking.has(name)) return waking.get(name);
  const app = getApp(name);
  const d = currentDeploy(app);
  if (app.status !== 'sleeping' || !d) return Promise.reject(new HttpError(503, `${name} is not sleeping`));

  const rc = runChannel(name);
  sys(rc, '☀️ Request received, waking up…');
  const t0 = Date.now();
  const promise = launch(app, d, rc)
    .then((proc) => {
      activate(app, d, proc);
      app.lastColdStartMs = Date.now() - t0;
      app.wakes = (app.wakes || 0) + 1;
      lastActive.set(name, Date.now());
      sys(rc, `==> Awake in ${app.lastColdStartMs} ms`);
      save();
    })
    .catch((e) => {
      sys(rc, `!! Wake failed: ${e.message}`);
      app.status = 'crashed';
      save();
      throw e;
    })
    .finally(() => {
      waking.delete(name);
      emitChange(name);
    });
  waking.set(name, promise);
  emitChange(name);
  return promise;
}

// ---------------------------------------------------------------- AI self-healing

const MAX_FILE_CHARS = 40_000;
const MAX_CONTEXT_CHARS = 150_000;
const normPath = (p) => p.replace(/\\/g, '/').replace(/^\.\//, '');

/** Repo-relative path that can't escape the checkout or touch git internals; null if unsafe. */
function safeRelPath(p) {
  const n = path.posix.normalize(normPath(String(p)));
  if (!n || n === '.' || n.startsWith('..') || n.startsWith('/') || /^[a-zA-Z]:/.test(n)) return null;
  if (n.split('/').some((seg) => seg === '.git' || seg === 'node_modules' || seg === '.venv')) return null;
  return n;
}

/** Collect what the AI needs: recent logs, the file tree, and the files that matter. */
async function gatherContext(app, d, mode) {
  const lines = mode === 'crash'
    ? logs.history(runChannel(app.name))
    : logs.history(buildChannel(app.name, d.id), buildLogFile(app.name, d.id));
  const logText = lines.slice(-250).map((e) => e.line).join('\n');

  let tree = [];
  const files = [];
  if (d.dir && fs.existsSync(path.join(d.dir, '.git'))) {
    const out = await exec('git', ['-c', 'core.longpaths=true', 'ls-files'], { cwd: d.dir, maxBuffer: 20e6 });
    tree = out.split('\n').filter(Boolean);
    const tracked = new Set(tree);

    // config + entry points + anything the logs mention
    const wanted = new Set(['package.json', 'Procfile', 'requirements.txt', 'pyproject.toml',
      'app.py', 'main.py', 'server.py', 'index.js', 'server.js', 'app.js', 'tsconfig.json']);
    const refs = /([\w./:@-]+\.(?:m?js|cjs|ts|tsx|jsx|py|json))/g;
    try {
      const pkg = JSON.parse(fs.readFileSync(path.join(d.dir, 'package.json'), 'utf8'));
      if (pkg.main) wanted.add(normPath(pkg.main));
      for (const s of Object.values(pkg.scripts || {})) for (const m of String(s).matchAll(refs)) wanted.add(normPath(m[1]));
    } catch { /* not a node app */ }
    for (const m of (readProcfile(d.dir) || '').matchAll(refs)) wanted.add(normPath(m[1]));
    const root = normPath(d.dir).toLowerCase() + '/';
    for (const m of normPath(logText).matchAll(refs)) {
      const p = m[1];
      const i = p.toLowerCase().indexOf(root);
      wanted.add(i >= 0 ? p.slice(i + root.length) : normPath(p));
    }

    let total = 0;
    for (const p of wanted) {
      if (!tracked.has(p)) continue;
      const content = fs.readFileSync(path.join(d.dir, p), 'utf8');
      if (content.length > MAX_FILE_CHARS || total + content.length > MAX_CONTEXT_CHARS) continue;
      files.push({ path: p, content });
      total += content.length;
    }
    if (tree.length > 500) tree = [...tree.slice(0, 500), `… and ${tree.length - 500} more files`];
  }
  return {
    app: app.name, mode, error: d.error, kind: d.kind,
    env: Object.keys(app.env), logs: logText, tree, files,
  };
}

export function diagnoseDeploy(name, id, { auto = false } = {}) {
  const app = getApp(name);
  const d = app.deploys.find((x) => x.id === id);
  if (!d) throw new HttpError(404, 'No such deploy');
  const mode = d.status === 'failed' ? 'build'
    : app.status === 'crashed' && d.id === app.currentDeploy ? 'crash' : null;
  if (!mode) throw new HttpError(400, 'Only failed deploys and crashed apps can be diagnosed');
  const status = ai.aiStatus();
  if (!status.enabled) throw new HttpError(400, `AI is off. ${status.reason}`);
  if (d.ai?.status === 'running') return;

  const rc = runChannel(name);
  d.ai = { status: 'running', mode, startedAt: Date.now() };
  sys(rc, `🤖 AI is analyzing ${mode === 'crash' ? 'the crash' : `failed deploy ${d.id}`}…`);
  save();
  emitChange(name);

  (async () => {
    try {
      const r = await ai.diagnose(await gatherContext(app, d, mode));
      r.fix.files = r.fix.files
        .map((f) => ({ path: safeRelPath(f.path), content: f.content }))
        .filter((f) => f.path)
        .slice(0, 5);
      if (!r.fix.files.length) r.fix.available = false;
      d.ai = { status: 'done', mode, ...r, finishedAt: Date.now() };
      sys(rc, `🤖 Diagnosis: ${r.title}`);
      if (auto && app.aiAutoFix && r.fix.available && !d.aiFixOf) {
        sys(rc, '🤖 Auto-fix is on. Applying the patch and redeploying…');
        await applyFix(name, d.id).catch((e) => sys(rc, `!! Auto-fix failed: ${e.message}`));
      }
    } catch (e) {
      d.ai = { status: 'error', mode, error: e.message };
      sys(rc, `!! AI diagnosis failed: ${e.message}`);
    } finally {
      save();
      emitChange(name);
    }
  })();
}

function autoDiagnose(app, d) {
  if (!ai.aiStatus().enabled || !db.apps[app.name]) return;
  try { diagnoseDeploy(app.name, d.id, { auto: true }); } catch { /* not diagnosable */ }
}

/** Commit the AI's patch on top of the broken code and deploy the result. */
export async function applyFix(name, id) {
  const app = getApp(name);
  const d = app.deploys.find((x) => x.id === id);
  const fix = d?.ai?.fix;
  if (!fix?.available) throw new HttpError(400, 'There is no AI fix for this deploy');
  if (d.ai.fixDeployId) throw new HttpError(409, 'This fix was already applied');
  if (!d.dir || !fs.existsSync(path.join(d.dir, '.git'))) throw new HttpError(400, 'The original code is no longer on disk');
  if (busy.has(name)) throw new HttpError(409, 'A deploy is already running for this app');

  const patchDir = path.join(DATA_DIR, 'patches', name, newId());
  await fsp.mkdir(path.dirname(patchDir), { recursive: true });
  await exec('git', ['-c', 'core.longpaths=true', 'clone', '--template=', d.dir, patchDir]);
  for (const f of fix.files) {
    const abs = path.join(patchDir, f.path);
    await fsp.mkdir(path.dirname(abs), { recursive: true });
    await fsp.writeFile(abs, f.content);
  }
  const git = (...args) => exec('git', ['-c', 'core.longpaths=true', '-c', 'user.name=Shipyard AI',
    '-c', 'user.email=ai@shipyard.local', ...args], { cwd: patchDir, maxBuffer: 20e6 });
  await git('add', '--', ...fix.files.map((f) => f.path));
  await git('commit', '-m', `AI fix: ${fix.summary || d.ai.title}`);
  // a patch file the user can apply to their own repo with `git am`
  d.ai.patch = (await git('format-patch', '-1', '--stdout')).slice(0, 80_000);

  const { deploy: next, done } = deploy(name, { source: 'ai-fix', repoDir: patchDir, aiFixOf: d.id });
  d.ai.fixDeployId = next.id;
  save();
  emitChange(name);
  done.finally(() => fsp.rm(patchDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 }).catch(() => {}));
  return next;
}

// ---------------------------------------------------------------- public API

export function deploy(name, { source = 'repo', branch, repoDir, aiFixOf } = {}) {
  const app = getApp(name);
  if (busy.has(name)) throw new HttpError(409, 'A deploy is already running for this app');
  const repo = repoDir || (source === 'push' ? repoPath(name) : app.repo);
  if (!repo) throw new HttpError(400, 'No repository set. Add a Git URL in Settings, or git push to this app.');

  const d = {
    id: newId(), status: 'building', source,
    branch: repoDir ? '' : branch || app.branch || '', createdAt: Date.now(),
  };
  if (aiFixOf) d.aiFixOf = aiFixOf;
  d.dir = path.join(BUILDS_DIR, name, d.id);
  app.deploys.unshift(d);
  busy.add(name);
  save();
  emitChange(name);

  const ch = buildChannel(name, d.id);
  logs.attachFile(ch, buildLogFile(name, d.id));

  const done = (async () => {
    const t0 = Date.now();
    try {
      sys(ch, `==> Deploy ${d.id} for "${name}"`);
      fs.mkdirSync(path.dirname(d.dir), { recursive: true });
      const isLocal = fs.existsSync(repo);
      // longpaths: Windows' 260-char limit; --template=: skip copying sample hooks.
      const args = ['-c', 'core.longpaths=true', 'clone', '--template=', ...(isLocal ? [] : ['--depth', '1'])];
      if (d.branch) args.push('--branch', d.branch);
      args.push(repo, d.dir);
      const label = { push: '(pushed code)', 'ai-fix': '(AI-patched code)' }[source] || repo;
      await runStep(ch, `git clone ${label}${d.branch ? ` --branch ${d.branch}` : ''}`,
        { cmd: 'git', args }, process.cwd(), { ...process.env, GIT_TERMINAL_PROMPT: '0' });

      const [hash, ...msg] = (await exec('git', ['-c', 'core.longpaths=true', 'log','-1', '--format=%h%n%s'], { cwd: d.dir })).split('\n');
      d.commit = hash;
      d.message = msg.join(' ');
      sys(ch, `==> Commit ${hash}: ${d.message}`);
      emitChange(name);

      const plan = detect(d.dir);
      Object.assign(d, { kind: plan.kind, start: plan.start, venv: !!plan.venv });
      sys(ch, `==> Detected a ${plan.kind} app`);
      const env = envFor(app, d, null);
      for (const step of plan.steps) await runStep(ch, step.label, step.spec, d.dir, env);

      d.status = 'starting';
      save();
      emitChange(name);
      const proc = await launch(app, d, ch);
      activate(app, d, proc);
      sys(ch, `==> ✔ Live at ${appUrl(name)} in ${((Date.now() - t0) / 1000).toFixed(1)}s`);
    } catch (e) {
      d.status = 'failed';
      d.error = e.message;
      sys(ch, `!! Deploy failed: ${e.message}`);
      if (routes.has(name)) sys(ch, '==> The previous version is still serving traffic.');
      // the failed checkout is kept (until the next failure) so the AI can read it
    } finally {
      d.finishedAt = Date.now();
      busy.delete(name);
      logs.detachFile(ch);
      prune(app);
      save();
      emitChange(name);
      setTimeout(() => logs.drop(ch), 60_000);
      if (d.status === 'failed') autoDiagnose(app, d);
    }
    return d;
  })();

  return { deploy: publicDeploy(d), done };
}

function prune(app) {
  const rm = (d) => {
    d.pruned = true;
    fsp.rm(d.dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 }).catch(() => {});
  };
  const kept = app.deploys.filter((d) => !d.pruned && ['live', 'superseded'].includes(d.status));
  for (const d of kept.slice(KEEP_BUILDS)) if (d.id !== app.currentDeploy) rm(d);
  // keep only the most recent failed checkout (for AI diagnosis / fixing)
  app.deploys.filter((d) => !d.pruned && d.status === 'failed').slice(1).forEach(rm);
  if (app.deploys.length > 50) app.deploys.length = 50;
}

/** Run an already-built deploy (restart, start, rollback). Returns a promise; validation errors throw immediately. */
function relaunch(name, d, message) {
  const app = getApp(name);
  if (busy.has(name)) throw new HttpError(409, 'Another deploy or restart is in progress');
  if (!d || d.pruned || !d.start || !fs.existsSync(d.dir)) throw new HttpError(400, 'That build is no longer available');
  busy.add(name);
  emitChange(name);
  const rc = runChannel(name);
  sys(rc, `==> ${message}`);
  return (async () => {
    try {
      activate(app, d, await launch(app, d, rc));
    } catch (e) {
      sys(rc, `!! ${e.message}`);
    } finally {
      busy.delete(name);
      emitChange(name);
    }
  })();
}

export function restart(name) {
  const app = getApp(name);
  if (!app.currentDeploy) throw new HttpError(400, 'Nothing deployed yet');
  return relaunch(name, currentDeploy(app), routes.has(name) ? 'Restarting (zero downtime)' : 'Starting');
}

export function rollback(name, id) {
  const app = getApp(name);
  const d = app.deploys.find((x) => x.id === id);
  if (!d) throw new HttpError(404, 'No such deploy');
  return relaunch(name, d, `Rolling back to ${d.id} (${d.commit})`);
}

export function stop(name) {
  const app = getApp(name);
  const p = procs.get(name);
  if (p) { p.stopping = true; killTree(p.child); }
  procs.delete(name);
  routes.delete(name);
  app.status = app.currentDeploy ? 'stopped' : 'idle';
  sys(runChannel(name), '==> Stopped');
  save();
  emitChange(name);
}

const hookScript = (name) => `#!/bin/sh
# Shipyard: build and deploy whatever was just pushed.
branch=""
while read oldrev newrev ref; do
  [ "$newrev" = "0000000000000000000000000000000000000000" ] && continue
  branch="\${ref#refs/heads/}"
done
[ -z "$branch" ] && exit 0
curl -sSN -X POST -H "x-shipyard: 1" -H "x-shipyard-token: ${INTERNAL_TOKEN}" \\
  "http://127.0.0.1:${PORT}/api/apps/${name}/deploy?source=push&branch=$branch&stream=1" \\
  || echo "Shipyard: could not reach the server on port ${PORT}. Is it running?"
`;

/** (Re)write an app's push hook, e.g. after the port, token or install folder changed. */
async function writeHook(name) {
  const hooks = path.join(repoPath(name), 'hooks');
  if (!fs.existsSync(repoPath(name))) return;
  await fsp.mkdir(hooks, { recursive: true });
  await fsp.writeFile(path.join(hooks, 'post-receive'), hookScript(name), { mode: 0o755 });
}

export async function createApp({ name, repo = '', branch = '' } = {}) {
  name = String(name || '').trim().toLowerCase();
  if (!/^[a-z0-9]([a-z0-9-]{0,30}[a-z0-9])?$/.test(name))
    throw new HttpError(400, 'Name must be 1-32 lowercase letters, numbers or dashes');
  if (RESERVED.has(name)) throw new HttpError(400, `"${name}" is reserved`);
  if (db.apps[name]) throw new HttpError(409, `An app named "${name}" already exists`);

  const bare = repoPath(name);
  await fsp.mkdir(REPOS_DIR, { recursive: true });
  await fsp.rm(bare, { recursive: true, force: true });
  await exec('git', ['init', '--bare', '-b', 'main', bare]);
  await exec('git', ['-C', bare, 'config', 'core.longpaths', 'true']);
  await writeHook(name);

  const app = {
    name, repo: String(repo).trim(), branch: String(branch).trim(), env: {},
    deploys: [], currentDeploy: null, status: 'idle', createdAt: Date.now(),
  };
  db.apps[name] = app;
  save();
  emitChange(name);
  return app;
}

export function updateApp(name, { repo, branch, env, sleep, aiAutoFix } = {}) {
  const app = getApp(name);
  if (sleep !== undefined) {
    const idle = Number(sleep.idleMinutes ?? sleepCfg(app).idleMinutes);
    if (!(idle >= 0.1 && idle <= 1440)) throw new HttpError(400, 'idleMinutes must be between 0.1 and 1440');
    app.sleep = { enabled: !!(sleep.enabled ?? sleepCfg(app).enabled), idleMinutes: idle };
  }
  if (aiAutoFix !== undefined) app.aiAutoFix = !!aiAutoFix;
  if (repo !== undefined) app.repo = String(repo).trim();
  if (branch !== undefined) app.branch = String(branch).trim();
  if (env !== undefined) {
    if (typeof env !== 'object' || Array.isArray(env)) throw new HttpError(400, 'env must be an object');
    for (const k of Object.keys(env)) {
      if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(k)) throw new HttpError(400, `Invalid variable name "${k}"`);
      if (k === 'PORT') throw new HttpError(400, 'PORT is set by Shipyard');
    }
    app.env = Object.fromEntries(Object.entries(env).map(([k, v]) => [k, String(v)]));
  }
  save();
  emitChange(name);
  return app;
}

export async function deleteApp(name) {
  getApp(name);
  if (busy.has(name)) throw new HttpError(409, 'Wait for the current deploy to finish');
  stop(name);
  delete db.apps[name];
  save();
  emitChange(name);
  const opts = { recursive: true, force: true, maxRetries: 5, retryDelay: 500 };
  await Promise.all([
    fsp.rm(path.join(BUILDS_DIR, name), opts),
    fsp.rm(path.join(LOGS_DIR, name), opts),
    fsp.rm(repoPath(name), opts),
    fsp.rm(path.join(DATA_DIR, 'patches', name), opts),
  ]).catch(() => {});
}

const publicDeploy = ({ dir, start, venv, ...d }) => d;

export function serialize(app) {
  const p = procs.get(app.name);
  return {
    name: app.name,
    repo: app.repo,
    branch: app.branch,
    env: app.env,
    status: app.status,
    building: busy.has(app.name),
    waking: waking.has(app.name),
    sleep: sleepCfg(app),
    sleptAt: app.sleptAt || null,
    lastActiveAt: lastActive.get(app.name) || null,
    lastColdStartMs: app.lastColdStartMs || null,
    wakes: app.wakes || 0,
    aiAutoFix: !!app.aiAutoFix,
    currentDeploy: app.currentDeploy,
    createdAt: app.createdAt,
    url: appUrl(app.name),
    pushUrl: SSH_TARGET
      ? `${SSH_TARGET}:${repoPath(app.name).replace(/\\/g, '/')}`
      : repoPath(app.name).replace(/\\/g, '/'),
    proc: p ? { port: p.port, pid: p.child.pid, startedAt: p.startedAt, restarts: p.restarts } : null,
    deploys: app.deploys.map(publicDeploy),
  };
}

/** On server start: clean up interrupted deploys and bring apps back up. */
export function boot() {
  for (const app of Object.values(db.apps)) {
    writeHook(app.name).catch(() => {});
    for (const d of app.deploys) {
      d.dir = path.join(BUILDS_DIR, app.name, d.id); // stays correct if the project folder moved
      if (d.status === 'building' || d.status === 'starting') {
        d.status = 'failed';
        d.error = 'Interrupted by a Shipyard restart';
      }
    }
    const d = currentDeploy(app);
    if ((app.status === 'running' || app.status === 'crashed') && d) {
      const rc = runChannel(app.name);
      sys(rc, '==> Shipyard started, bringing app back up');
      launch(app, d, rc)
        .then((p) => activate(app, d, p))
        .catch((e) => {
          sys(rc, `!! ${e.message}`);
          app.status = 'crashed';
          save();
          emitChange(app.name);
        });
    }
    // sleeping apps stay asleep; the next request wakes them
  }
  save();
  setInterval(checkIdle, 5_000).unref();
}

export function shutdown() {
  for (const p of procs.values()) { p.stopping = true; killTree(p.child, true); }
}
