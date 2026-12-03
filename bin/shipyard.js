#!/usr/bin/env node
// Shipyard command line: `npx github:Yashasshetty21/Shipyard` or, once installed, `shipyard`.
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';

const pkg = createRequire(import.meta.url)('../package.json');
const args = process.argv.slice(2);
const has = (...names) => names.some((n) => args.includes(n));
const value = (name) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
};
const fail = (msg) => { console.error(`\n  ${msg}\n`); process.exit(1); };

if (has('--help', '-h')) {
  console.log(`
  ⛵ Shipyard ${pkg.version}: a self-hosted PaaS that fixes itself and sleeps when idle

  Usage
    shipyard [options]

  Options
    --port <n>     Port for the dashboard and apps (default 8080)
    --data <dir>   Where apps, builds and logs are kept (default ~/.shipyard/data)
    -v, --version  Print the version
    -h, --help     Show this help

  Settings and secrets (e.g. GEMINI_API_KEY) can go in ~/.shipyard/.env.
  To run on a server with your own domain and HTTPS, see DEPLOY.md.
`);
  process.exit(0);
}
if (has('--version', '-v')) { console.log(pkg.version); process.exit(0); }

// Requirements
const major = Number(process.versions.node.split('.')[0]);
if (major < 20) fail(`Shipyard needs Node.js 20 or newer. You have ${process.version}. Get it from https://nodejs.org`);
try { execFileSync('git', ['--version'], { stdio: 'ignore' }); }
catch { fail('Shipyard needs git. Install it from https://git-scm.com and try again.'); }

// Options -> environment (flags beat environment variables, which beat defaults)
const home = path.resolve(process.env.SHIPYARD_HOME || path.join(os.homedir(), '.shipyard'));
process.env.SHIPYARD_HOME = home;
if (value('--data')) process.env.SHIPYARD_DATA = path.resolve(value('--data'));
process.env.SHIPYARD_DATA ||= path.join(home, 'data');
if (value('--port')) {
  const port = Number(value('--port'));
  if (!Number.isInteger(port) || port < 1 || port > 65535) fail(`"${value('--port')}" is not a valid port.`);
  process.env.SHIPYARD_PORT = String(port);
}
fs.mkdirSync(home, { recursive: true });

await import('../src/server.js');
