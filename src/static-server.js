// Runtime for static sites: `node static-server.js <dir>`, listens on $PORT.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { MIME } from './mime.js';

const root = path.resolve(process.argv[2] || '.');
const port = Number(process.env.PORT || 3000);

http
  .createServer((req, res) => {
    let rel;
    try { rel = decodeURIComponent(new URL(req.url, 'http://x').pathname); }
    catch { res.writeHead(400); return res.end(); }
    if (rel.split('/').some((seg) => seg.startsWith('.'))) { res.writeHead(404); return res.end(); }

    let file = path.join(root, rel);
    if (!file.startsWith(root)) { res.writeHead(403); return res.end(); }
    if (fs.existsSync(file) && fs.statSync(file).isDirectory()) file = path.join(file, 'index.html');
    if (!fs.existsSync(file)) file = path.join(root, 'index.html'); // SPA fallback

    res.writeHead(200, { 'content-type': MIME[path.extname(file)] || 'application/octet-stream' });
    fs.createReadStream(file).pipe(res);
  })
  .listen(port, () => console.log(`static site serving ${root} on port ${port}`));
