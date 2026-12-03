// Dashboard login: one password, HMAC-signed session cookies (survive restarts), login rate limiting,
// and an internal token so git push hooks running on this machine can trigger deploys.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { DATA_DIR, PASSWORD } from './config.js';

export const AUTH_ENABLED = !!PASSWORD;
const COOKIE = 'shipyard_session';
const SESSION_DAYS = 7;
const MAX_FAILS = 5;
const LOCKOUT_MS = 15 * 60_000;

// A random secret per installation, kept in data/ (never committed).
const SECRET_FILE = path.join(DATA_DIR, 'secret.key');
if (!fs.existsSync(SECRET_FILE)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.writeFileSync(SECRET_FILE, crypto.randomBytes(32).toString('hex'), { mode: 0o600 });
}
const SECRET = fs.readFileSync(SECRET_FILE, 'utf8').trim();

/** Token git hooks send so they can call the deploy API without a browser session. */
export const INTERNAL_TOKEN = crypto.createHmac('sha256', SECRET).update('internal-hook-token').digest('hex');

const sign = (value) => crypto.createHmac('sha256', SECRET).update(value).digest('hex');
const sha = (s) => crypto.createHash('sha256').update(String(s)).digest();
const safeEqual = (a, b) => crypto.timingSafeEqual(sha(a), sha(b)); // hashing first makes lengths equal

function parseCookies(req) {
  const out = {};
  for (const part of String(req.headers.cookie || '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}

export function isAuthenticated(req) {
  if (!AUTH_ENABLED) return true;
  const token = req.headers['x-shipyard-token'];
  if (token && safeEqual(token, INTERNAL_TOKEN)) return true;
  const raw = parseCookies(req)[COOKIE];
  if (!raw) return false;
  const [expires, mac] = raw.split('.');
  if (!expires || !mac || !safeEqual(mac, sign(expires))) return false;
  return Number(expires) > Date.now();
}

const isHttps = (req) => req.headers['x-forwarded-proto'] === 'https';

function sessionCookie(req, value, maxAgeSeconds) {
  return [
    `${COOKIE}=${encodeURIComponent(value)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${maxAgeSeconds}`,
    isHttps(req) ? 'Secure' : null,
  ].filter(Boolean).join('; ');
}

// ---------------------------------------------------------------- login rate limiting

const failures = new Map(); // ip -> { count, until }

export function clientIp(req) {
  const remote = req.socket.remoteAddress || '';
  const fromLocalProxy = remote === '127.0.0.1' || remote === '::1' || remote === '::ffff:127.0.0.1';
  const forwarded = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
  return fromLocalProxy && forwarded ? forwarded : remote;
}

/** Returns { ok, status, setCookie?, error? }. */
export function login(req, password) {
  const ip = clientIp(req);
  const f = failures.get(ip);
  if (f && f.count >= MAX_FAILS && f.until > Date.now()) {
    return { ok: false, status: 429, error: 'Too many attempts. Try again in 15 minutes.' };
  }
  if (!safeEqual(String(password || ''), PASSWORD)) {
    const next = f && f.until > Date.now() ? f.count + 1 : 1;
    failures.set(ip, { count: next, until: Date.now() + LOCKOUT_MS });
    return { ok: false, status: 401, error: 'Wrong password.' };
  }
  failures.delete(ip);
  const expires = String(Date.now() + SESSION_DAYS * 86_400_000);
  return { ok: true, status: 200, setCookie: sessionCookie(req, `${expires}.${sign(expires)}`, SESSION_DAYS * 86_400) };
}

export const logoutCookie = (req) => sessionCookie(req, '', 0);

export const LOGIN_PAGE = `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1"><title>Sign in · Shipyard</title>
<link rel="icon" href="data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100'><text y='.9em' font-size='90'>⛵</text></svg>">
<style>
*{box-sizing:border-box}body{margin:0;min-height:100vh;display:grid;place-items:center;background:#0b0d12;color:#e6e8ee;font:15px system-ui,-apple-system,'Segoe UI',sans-serif}
form{width:min(360px,90vw);background:#12151c;border:1px solid #232836;border-radius:14px;padding:28px}
h1{margin:0 0 4px;font-size:20px}p{margin:0 0 20px;color:#8b93a7;font-size:14px}
input{width:100%;padding:10px 12px;border-radius:8px;border:1px solid #232836;background:#0b0d12;color:inherit;font:inherit;outline:none}
input:focus{border-color:#7c5cff;box-shadow:0 0 0 3px rgba(124,92,255,.2)}
button{width:100%;margin-top:14px;padding:10px;border:0;border-radius:8px;background:#7c5cff;color:#fff;font:inherit;font-weight:600;cursor:pointer}
.err{color:#f04f5a;font-size:13px;min-height:18px;margin-top:10px}
</style></head><body>
<form id="f"><h1>⛵ Shipyard</h1><p>Sign in to manage your apps.</p>
<input id="pw" type="password" placeholder="Password" autocomplete="current-password" autofocus required>
<button>Sign in</button><div class="err" id="err"></div></form>
<script>
document.getElementById('f').onsubmit = async (e) => {
  e.preventDefault();
  const r = await fetch('/login', { method: 'POST', headers: { 'content-type': 'application/json', 'x-shipyard': '1' },
    body: JSON.stringify({ password: document.getElementById('pw').value }) });
  if (r.ok) location.href = '/';
  else document.getElementById('err').textContent = (await r.json().catch(() => ({}))).error || 'Sign-in failed';
};
</script></body></html>`;
