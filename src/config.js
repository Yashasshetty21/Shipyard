import path from 'node:path';

// Load secrets like GEMINI_API_KEY from a local .env file, if there is one (never committed: see .gitignore).
try { process.loadEnvFile('.env'); } catch { /* no .env file, that's fine */ }

export const PORT = Number(process.env.SHIPYARD_PORT || 8080);
export const DATA_DIR = path.resolve(process.env.SHIPYARD_DATA || 'data');
export const appUrl = (name) => `http://${name}.localhost:${PORT}`;
