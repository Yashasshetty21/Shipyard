const http = require('http');
const port = process.env.PORT || 3000;
const greeting = process.env.GREETING || 'Hello from Shipyard';
const started = new Date();

http.createServer((req, res) => {
  console.log(`${req.method} ${req.url}`);
  res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
  res.end(`<!doctype html><title>hello-node</title>
<body style="font:18px system-ui;background:#0b0d12;color:#e6e8ee;display:grid;place-items:center;height:100vh;margin:0">
<div style="text-align:center"><div style="font-size:64px">⛵</div><h1>${greeting}</h1>
<p style="color:#8b93a7">Running on port ${port} · up since ${started.toLocaleTimeString()}</p></div>`);
}).listen(port, () => console.log(`hello-node listening on ${port}`));
