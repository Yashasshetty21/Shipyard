import path from 'node:path';

// Load settings/secrets like GEMINI_API_KEY from .env files, if present (never committed: see .gitignore).
// Real environment variables always win over values in these files.
try { process.loadEnvFile('.env'); } catch { /* no .env here, that's fine */ }
if (process.env.SHIPYARD_HOME) {
  try { process.loadEnvFile(path.join(process.env.SHIPYARD_HOME, '.env')); } catch { /* none, fine */ }
}

export const PORT = Number(process.env.SHIPYARD_PORT || 8080);
export const DATA_DIR = path.resolve(process.env.SHIPYARD_DATA || 'data');

// Public mode: set SHIPYARD_DOMAIN (e.g. apps.example.com) to serve apps at https://<app>.apps.example.com,
// and SHIPYARD_DASHBOARD_HOST (e.g. shipyard.example.com) for the dashboard. Leave both empty for local mode.
export const DOMAIN = (process.env.SHIPYARD_DOMAIN || '').trim().toLowerCase().replace(/^\*?\./, '');
export const DASHBOARD_HOST = (process.env.SHIPYARD_DASHBOARD_HOST || '').trim().toLowerCase();
export const PUBLIC_MODE = !!DOMAIN;

// Dashboard password. Required in public mode; optional locally.
export const PASSWORD = process.env.SHIPYARD_PASSWORD || '';

// How users reach this server over SSH for `git push` (e.g. deploy@shipyard.example.com). Optional.
export const SSH_TARGET = (process.env.SHIPYARD_SSH || '').trim();

export const appUrl = (name) => (PUBLIC_MODE ? `https://${name}.${DOMAIN}` : `http://${name}.localhost:${PORT}`);
export const dashboardUrl = () => (DASHBOARD_HOST ? `https://${DASHBOARD_HOST}` : `http://localhost:${PORT}`);

if (PUBLIC_MODE && !PASSWORD) {
  console.error('\n  Refusing to start: SHIPYARD_DOMAIN is set but SHIPYARD_PASSWORD is not.');
  console.error('  On the public internet the dashboard must have a password (anyone could deploy code otherwise).\n');
  process.exit(1);
}
if (PUBLIC_MODE && PASSWORD.length < 12) {
  console.error('\n  Refusing to start: SHIPYARD_PASSWORD must be at least 12 characters in public mode.\n');
  process.exit(1);
}
