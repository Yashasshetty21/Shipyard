// Tiny JSON-file database. Everything lives in data/state.json.
import fs from 'node:fs';
import path from 'node:path';
import { DATA_DIR } from './config.js';

const FILE = path.join(DATA_DIR, 'state.json');
fs.mkdirSync(DATA_DIR, { recursive: true });

export const db = fs.existsSync(FILE)
  ? JSON.parse(fs.readFileSync(FILE, 'utf8'))
  : { apps: {} };

let timer = null;
export function save() {
  clearTimeout(timer);
  timer = setTimeout(flush, 50);
}

export function flush() {
  clearTimeout(timer);
  fs.writeFileSync(FILE + '.tmp', JSON.stringify(db, null, 2));
  fs.renameSync(FILE + '.tmp', FILE);
}
