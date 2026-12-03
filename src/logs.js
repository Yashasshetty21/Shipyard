// Log bus: named channels with an in-memory ring buffer, live subscribers,
// and optional persistence to a file (used for build logs).
import fs from 'node:fs';
import path from 'node:path';
import { EventEmitter } from 'node:events';

const MAX_LINES = 3000;
const ANSI = /\x1b\[[0-9;?]*[A-Za-z]/g;

const buffers = new Map();
const files = new Map();
const bus = new EventEmitter();
bus.setMaxListeners(0);

export function push(channel, line, stream = 'out') {
  const entry = { t: Date.now(), line: String(line).replace(ANSI, ''), stream };
  let buf = buffers.get(channel);
  if (!buf) buffers.set(channel, (buf = []));
  buf.push(entry);
  if (buf.length > MAX_LINES) buf.splice(0, buf.length - MAX_LINES);
  files.get(channel)?.write(JSON.stringify(entry) + '\n');
  bus.emit(channel, entry);
}

export function history(channel, file) {
  const buf = buffers.get(channel);
  if (buf) return buf.slice();
  if (file && fs.existsSync(file)) {
    return fs
      .readFileSync(file, 'utf8')
      .split('\n')
      .filter(Boolean)
      .map((l) => { try { return JSON.parse(l); } catch { return null; } })
      .filter(Boolean);
  }
  return [];
}

export function subscribe(channel, fn) {
  bus.on(channel, fn);
  return () => bus.off(channel, fn);
}

export function attachFile(channel, file) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  files.set(channel, fs.createWriteStream(file, { flags: 'a' }));
}

export function detachFile(channel) {
  files.get(channel)?.end();
  files.delete(channel);
}

/** Drop the in-memory copy (history() falls back to the file). */
export function drop(channel) {
  buffers.delete(channel);
}

/** Split a readable stream into lines and push each one. */
export function pipe(channel, readable, stream) {
  if (!readable) return;
  let rest = '';
  readable.setEncoding('utf8');
  readable.on('data', (chunk) => {
    rest += chunk;
    const parts = rest.split(/\r?\n|\r/);
    rest = parts.pop();
    for (const p of parts) push(channel, p, stream);
  });
  readable.on('end', () => {
    if (rest) push(channel, rest, stream);
    rest = '';
  });
}
