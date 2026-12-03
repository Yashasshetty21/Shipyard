// One port does everything:
//   localhost:8080            -> dashboard + API
//   <app>.localhost:8080      -> reverse proxy to that app's live process
import http from 'node:http';
import net from 'node:net';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PORT, DATA_DIR, DOMAIN, DASHBOARD_HOST, PUBLIC_MODE, dashboardUrl } from './config.js';
import * as auth from './auth.js';
import { db, flush } from './store.js';
import { MIME } from './mime.js';
import * as D from './deployer.js';
import * as logs from './logs.js';
import { events } from './events.js';
import { aiStatus } from './ai.js';

const PUBLIC_DIR = fileURLToPath(new URL('../public/', import.meta.url));
const DASHBOARD_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]', 'shipyard.localhost', DASHBOARD_HOST].filter(Boolean));

function hostname(req) {
  const h = String(req.headers.host || '').toLowerCase();
  return h.startsWith('[') ? h.slice(0, h.indexOf(']') + 1) : h.split(':')[0];
}

/** "hello.apps.example.com" or "hello.localhost" -> "hello"; anything else -> null. */
function appNameFromHost(host) {
  if (DOMAIN && host.endsWith(`.${DOMAIN}`)) {
    const sub = host.slice(0, -(DOMAIN.length + 1));
    return /^[a-z0-9-]+$/.test(sub) ? sub : null;
  }
  const local = host.match(/^([a-z0-9-]+)\.localhost$/)?.[1];
  return local && local !== 'shipyard' ? local : null;
}

const isLoopback = (req) => ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress);

// ---------------------------------------------------------------- helpers

function sendJson(res, status, data) {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
  res.end(JSON.stringify(data));
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let raw = '';
    req.setEncoding('utf8');
    req.on('data', (c) => {
      raw += c;
      if (raw.length > 1e6) { reject(new D.HttpError(413, 'Body too large')); req.destroy(); }
    });
    req.on('end', () => {
      if (!raw) return resolve({});
      try { resolve(JSON.parse(raw)); } catch { reject(new D.HttpError(400, 'Invalid JSON')); }
    });
    req.on('error', reject);
  });
}

/** Server-Sent Events. `setup(send)` returns a cleanup function. */
function sse(req, res, setup) {
  res.writeHead(200, {
    'content-type': 'text/event-stream',
    'cache-control': 'no-store',
    connection: 'keep-alive',
  });
  res.write(':ok\n\n');
  const send = (data) => res.write(`data: ${JSON.stringify(data)}\n\n`);
  const cleanup = setup(send);
  const heartbeat = setInterval(() => res.write(':hb\n\n'), 15_000);
  req.on('close', () => { clearInterval(heartbeat); cleanup?.(); });
}

function page(res, status, title, body) {
  res.writeHead(status, { 'content-type': 'text/html; charset=utf-8' });
  res.end(`<!doctype html><meta charset="utf-8"><title>${title}</title>
<style>body{font:16px system-ui,sans-serif;background:#0b0d12;color:#e6e8ee;display:grid;place-items:center;height:100vh;margin:0}
div{text-align:center;max-width:420px}h1{font-size:22px;margin:0 0 8px}p{color:#8b93a7}a{color:#a28bff}</style>
<div><h1>${title}</h1><p>${body}</p><p><a href="${dashboardUrl()}">Open the Shipyard dashboard</a></p></div>`);
}

function serveStatic(res, pathname) {
  const rel = pathname === '/' ? 'index.html' : decodeURIComponent(pathname).replace(/^\/+/, '');
  let file = path.join(PUBLIC_DIR, rel);
  if (!file.startsWith(PUBLIC_DIR) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
    file = path.join(PUBLIC_DIR, 'index.html');
  }
  res.writeHead(200, { 'content-type': MIME[path.extname(file)] || 'application/octet-stream', 'cache-control': 'no-cache' });
  fs.createReadStream(file).pipe(res);
}

// ---------------------------------------------------------------- proxy

async function proxy(name, req, res) {
  const app = db.apps[name];
  if (!app) return page(res, 404, 'No such app', `Nothing is deployed at <b>${name}</b>.`);

  const release = D.trackConnection(name);
  res.on('close', release);

  // Scale-to-zero: hold the request while the app boots, then serve it.
  let coldStart = 0;
  if (!D.routes.has(name) && D.isSleeping(name)) {
    const t0 = Date.now();
    try { await D.wake(name); } catch { /* falls through to the 503 below */ }
    coldStart = Date.now() - t0;
  }

  const port = D.routes.get(name);
  if (!port) {
    return page(res, 503, `${name} isn't running`, `The app is <b>${app.status}</b>. Deploy or start it from the dashboard.`);
  }
  const headers = {
    ...req.headers,
    'x-forwarded-for': req.socket.remoteAddress,
    'x-forwarded-host': req.headers.host,
    'x-forwarded-proto': isLoopback(req) && req.headers['x-forwarded-proto'] === 'https' ? 'https' : 'http',
  };
  const upstream = http.request({ host: '127.0.0.1', port, method: req.method, path: req.url, headers }, (up) => {
    const out = { ...up.headers };
    if (coldStart) out['x-shipyard-cold-start'] = `${coldStart}ms`;
    res.writeHead(up.statusCode, out);
    up.pipe(res);
  });
  upstream.on('error', () => {
    if (!res.headersSent) page(res, 502, 'Bad gateway', `<b>${name}</b> didn't respond. Check its logs.`);
    else res.destroy();
  });
  req.pipe(upstream);
}

/** WebSocket (and any other Upgrade) passthrough. */
async function proxyUpgrade(req, socket, head) {
  const name = appNameFromHost(hostname(req));
  if (!name || !db.apps[name]) return socket.destroy();
  const release = D.trackConnection(name); // an open websocket keeps the app awake
  socket.on('close', release);
  if (!D.routes.has(name) && D.isSleeping(name)) await D.wake(name).catch(() => {});
  const port = D.routes.get(name);
  if (!port) return socket.destroy();
  const up = net.connect(port, '127.0.0.1', () => {
    let raw = `${req.method} ${req.url} HTTP/${req.httpVersion}\r\n`;
    for (let i = 0; i < req.rawHeaders.length; i += 2) raw += `${req.rawHeaders[i]}: ${req.rawHeaders[i + 1]}\r\n`;
    up.write(raw + '\r\n');
    if (head?.length) up.write(head);
    up.pipe(socket);
    socket.pipe(up);
  });
  up.on('error', () => socket.destroy());
  socket.on('error', () => up.destroy());
}

// ---------------------------------------------------------------- API

async function api(req, res, url) {
  const p = url.pathname;
  const m = req.method;

  // Browsers can't add custom headers cross-site without a CORS preflight we never
  // approve, so this blocks other websites from driving the API (CSRF).
  if (m !== 'GET' && req.headers['x-shipyard'] !== '1') throw new D.HttpError(403, 'Missing x-shipyard header');

  if (p === '/api/info' && m === 'GET') {
    return sendJson(res, 200, { ai: aiStatus(), port: PORT, auth: auth.AUTH_ENABLED, public: PUBLIC_MODE, domain: DOMAIN || 'localhost' });
  }
  if (p === '/api/apps' && m === 'GET') return sendJson(res, 200, Object.values(db.apps).map(D.serialize));
  if (p === '/api/apps' && m === 'POST') return sendJson(res, 201, D.serialize(await D.createApp(await readBody(req))));
  if (p === '/api/events' && m === 'GET') {
    return sse(req, res, (send) => {
      events.on('change', send);
      return () => events.off('change', send);
    });
  }

  const match = p.match(/^\/api\/apps\/([a-z0-9-]+)(?:\/(.+))?$/);
  if (!match) throw new D.HttpError(404, 'Not found');
  const [, name, rest = ''] = match;
  D.getApp(name);

  if (rest === '' && m === 'GET') return sendJson(res, 200, D.serialize(D.getApp(name)));
  if (rest === '' && m === 'PATCH') return sendJson(res, 200, D.serialize(D.updateApp(name, await readBody(req))));
  if (rest === '' && m === 'DELETE') { await D.deleteApp(name); return sendJson(res, 200, { ok: true }); }

  if (rest === 'deploy' && m === 'POST') {
    const q = url.searchParams;
    const { deploy, done } = D.deploy(name, {
      source: q.get('source') === 'push' ? 'push' : 'repo',
      branch: q.get('branch') || undefined,
    });
    if (!q.get('stream')) return sendJson(res, 202, deploy);

    // Plain-text stream, used by the git post-receive hook so `git push` shows the build.
    res.writeHead(200, { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' });
    const ch = D.buildChannel(name, deploy.id);
    for (const e of logs.history(ch)) res.write(e.line + '\n');
    const unsubscribe = logs.subscribe(ch, (e) => res.write(e.line + '\n'));
    req.on('close', unsubscribe);
    done.then(() => { unsubscribe(); res.end(); });
    return;
  }

  if (rest === 'restart' && m === 'POST') { D.restart(name); return sendJson(res, 202, { ok: true }); }
  if (rest === 'stop' && m === 'POST') { D.stop(name); return sendJson(res, 200, { ok: true }); }
  const rb = rest.match(/^rollback\/([a-z0-9]+)$/);
  if (rb && m === 'POST') { D.rollback(name, rb[1]); return sendJson(res, 202, { ok: true }); }
  const aiRoute = rest.match(/^deploys\/([a-z0-9]+)\/(diagnose|fix)$/);
  if (aiRoute && m === 'POST') {
    const [, id, action] = aiRoute;
    if (action === 'diagnose') { D.diagnoseDeploy(name, id); return sendJson(res, 202, { ok: true }); }
    return sendJson(res, 202, await D.applyFix(name, id));
  }

  if (rest === 'logs' && m === 'GET') {
    const id = url.searchParams.get('deploy');
    const ch = id ? D.buildChannel(name, id) : D.runChannel(name);
    const past = logs.history(ch, id ? D.buildLogFile(name, id) : null);
    return sse(req, res, (send) => {
      for (const e of past) send(e);
      return logs.subscribe(ch, send);
    });
  }

  throw new D.HttpError(404, 'Not found');
}

// ---------------------------------------------------------------- server

async function onRequest(req, res) {
  const host = hostname(req);
  const url = new URL(req.url, 'http://localhost');

  // Caddy asks this before getting an HTTPS certificate for a hostname ("on-demand TLS"),
  // so certificates are only issued for the dashboard and apps that actually exist.
  if (url.pathname === '/api/caddy/ask' && isLoopback(req)) {
    const domain = String(url.searchParams.get('domain') || '').toLowerCase();
    const name = appNameFromHost(domain);
    const known = domain === DASHBOARD_HOST || (name && db.apps[name]);
    res.writeHead(known ? 200 : 404);
    return res.end();
  }

  const sub = appNameFromHost(host);
  if (sub) return proxy(sub, req, res);

  // Only answer to known hostnames (blocks DNS-rebinding attacks).
  if (!DASHBOARD_HOSTS.has(host)) { res.writeHead(403); return res.end('Forbidden host'); }

  try {
    if (url.pathname === '/login') {
      if (req.method === 'GET') {
        if (!auth.AUTH_ENABLED || auth.isAuthenticated(req)) { res.writeHead(302, { location: '/' }); return res.end(); }
        res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
        return res.end(auth.LOGIN_PAGE);
      }
      if (req.method === 'POST') {
        if (req.headers['x-shipyard'] !== '1') throw new D.HttpError(403, 'Missing x-shipyard header');
        const { password } = await readBody(req);
        const result = auth.login(req, password);
        if (!result.ok) return sendJson(res, result.status, { error: result.error });
        res.setHeader('set-cookie', result.setCookie);
        return sendJson(res, 200, { ok: true });
      }
    }
    if (url.pathname === '/logout' && req.method === 'POST') {
      res.setHeader('set-cookie', auth.logoutCookie(req));
      return sendJson(res, 200, { ok: true });
    }

    // Everything else on the dashboard host needs a session (or the git hook's internal token).
    if (!auth.isAuthenticated(req)) {
      if (url.pathname.startsWith('/api/')) throw new D.HttpError(401, 'Sign in required');
      res.writeHead(302, { location: '/login' });
      return res.end();
    }

    if (url.pathname.startsWith('/api/')) return await api(req, res, url);
    if (req.method === 'GET') return serveStatic(res, url.pathname);
    throw new D.HttpError(405, 'Method not allowed');
  } catch (e) {
    const status = e.status || 500;
    if (status === 500) console.error(e);
    if (!res.headersSent) sendJson(res, status, { error: e.message });
    else res.end();
  }
}

// Listen on loopback only: this server runs code from git repos, so it must not be on your LAN.
const hosts = (process.env.SHIPYARD_HOST || '127.0.0.1,::1').split(',');
let listening = 0;
for (const host of hosts) {
  const server = http.createServer(onRequest);
  server.on('upgrade', proxyUpgrade);
  server.on('error', (e) => {
    if (host === '::1' && e.code === 'EADDRNOTAVAIL') return; // no IPv6, fine
    console.error(e.code === 'EADDRINUSE'
      ? `\n  Port ${PORT} is already in use. Stop whatever is using it, or pick another port: shipyard --port 8081\n`
      : `Could not listen on ${host}:${PORT}: ${e.message}`);
    process.exit(1);
  });
  server.listen(PORT, host, () => {
    if (++listening === 1) {
      console.log(`\n  ⛵ Shipyard is running\n`);
      console.log(`  Dashboard   ${dashboardUrl()}${PUBLIC_MODE ? ` (internally http://127.0.0.1:${PORT})` : ''}`);
      console.log(`  Apps        ${PUBLIC_MODE ? `https://<name>.${DOMAIN}` : `http://<name>.localhost:${PORT}`}`);
      console.log(`  Login       ${auth.AUTH_ENABLED ? 'password required' : 'off (local mode)'}`);
      console.log(`  Data        ${DATA_DIR}\n`);
      D.boot();
    }
  });
}

function shutdown() {
  console.log('\nStopping apps...');
  D.shutdown();
  flush();
  process.exit(0);
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
