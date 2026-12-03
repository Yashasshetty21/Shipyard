

https://github.com/user-attachments/assets/fcc76ae2-a151-46a8-b90c-fb80348cb653

# ⛵ Shipyard

**The self-hosted PaaS that fixes itself and sleeps when idle.**

`git push`, and Shipyard builds your app, runs it, and gives it a URL. Idle apps scale to zero, so 50 side projects fit on one laptop. When a deploy breaks, AI reads the logs and your code, explains the problem in plain English, and can fix it with one click (or with no clicks at all).

The core is pure Node.js and git. The AI doctor works with **Google Gemini (free tier, no extra packages)** or **Anthropic Claude** (paid, adds `@anthropic-ai/sdk`).

## 🚀 Try it in one command

**On your laptop** (needs Node.js 20+ and git):

```bash
npx github:Yashasshetty21/Shipyard
```

Then open **http://localhost:8080**. Your apps appear at `http://<name>.localhost:8080`. Data is kept in `~/.shipyard`. Run `npx github:Yashasshetty21/Shipyard --help` for options such as `--port`.

**On your own server** (Ubuntu/Debian, with your domain and automatic HTTPS):

```bash
curl -fsSL https://raw.githubusercontent.com/Yashasshetty21/Shipyard/main/deploy/install.sh | bash
```

It asks for your dashboard domain, apps domain and a password, checks your DNS, and sets up everything else. Prefer to read it first? See [deploy/install.sh](deploy/install.sh) and the step-by-step [DEPLOY.md](DEPLOY.md).

## What makes it different

### 💤 Scale to zero
After N minutes without traffic, an app is stopped and uses **0 MB of RAM**. The next request is **held by the proxy** while the app boots (about 0.8s for a Node app), then answered normally. The visitor sees a slightly slower first response, not an error.

- Several requests arriving at a sleeping app share a single wake-up
- Open WebSockets and in-flight requests keep an app awake
- Each response that triggered a wake-up carries an `x-shipyard-cold-start: 828ms` header
- Configurable per app (default: sleep after 10 idle minutes)

### 🤖 Self-healing deploys
When a deploy fails or an app keeps crashing:

1. **Diagnose:** Shipyard sends the AI (Gemini or Claude) the build or crash logs, the file tree, and the files that matter: config files, entry points, and any file mentioned in a stack trace.
2. **Explain:** you get a one-line headline, a plain-English explanation, a confidence level, and any missing environment variables.
3. **Fix:** if the bug is in your code, the AI returns the corrected files. **Fix it & redeploy** commits the patch on top of your code (`AI fix: …`) and deploys it.
4. **Keep it:** the fix is also offered as a `git am` patch, so you can apply it to your own repo.

Turn on **auto-fix** and the whole loop runs with nobody clicking: fail → diagnose → patch → live. It runs at most once per failure, and an AI fix is never itself auto-fixed, so it can't loop.

```
git push shipyard main
remote: ==> Detected a node app
remote: $ npm install
remote: ==> Health check passed
remote: ==> ✔ Live at http://hello.localhost:8080 in 8.0s
```

## All features

- **Deploy from a Git URL or `git push`**: every app gets its own git remote, and the build log streams back into your terminal
- **Auto-detects the app type**: Node (`package.json`), Python (`requirements.txt`), anything with a `Procfile`, or static sites (`index.html`)
- **Subdomain routing**: a built-in reverse proxy serves each app at `http://<name>.localhost:8080`, WebSockets included
- **Zero-downtime deploys and restarts**: the new version starts and passes a health check before traffic switches to it
- **Failed deploys can't break production**: if a build fails, the old version keeps serving
- **One-click rollbacks**: the last 5 builds stay on disk, so rolling back is instant
- **Crash recovery**: crashed apps restart automatically, waiting a little longer after each failed attempt
- **Live logs**: build and runtime logs stream to the dashboard over Server-Sent Events
- **Environment variables**: edited in the dashboard and applied with a zero-downtime restart
- **Survives reboots**: apps that were running come back up when Shipyard starts

## Run it from a clone (for development)

Requires Node 20+ and git.

```bash
git clone https://github.com/Yashasshetty21/Shipyard.git
cd Shipyard
npm install
npm start
```

Open **http://localhost:8080**. When run this way, data is kept in `./data` and settings in `./.env`.

### Turn on the AI deploy doctor (optional)

Without a key, everything else works and the AI panels explain how to turn it on.

| Provider | Cost | Setup | Default model |
|---|---|---|---|
| **Google Gemini** | Free tier available | `$env:GEMINI_API_KEY = "..."` | `gemini-3.5-flash-lite` |
| **Anthropic Claude** | Pay per use (~cents per diagnosis) | `npm install`, then `$env:ANTHROPIC_API_KEY = "..."` | `claude-opus-5-5` |

```powershell
$env:GEMINI_API_KEY = "your-key"   # from aistudio.google.com
npm start
```

- If both keys are set, Claude is used. Force one with `SHIPYARD_AI=gemini` or `SHIPYARD_AI=claude`.
- Change the model with `SHIPYARD_AI_MODEL` (e.g. `gemini-3.8-flash`, `claude-haiku-5-5`).
- **Privacy:** on Gemini's *free* tier, Google may use the logs and source files you send to improve its products. For private code, use a paid key.
- Gemini uses the REST `generateContent` API with JSON mode. Shipyard checks every AI answer against its schema before using it, whichever provider wrote it.

## Deploy something

**Option A: a Git URL.** Click **New app**, paste a public repo URL, and it deploys.

**Option B: git push.** Create an app with no repo, then from your project folder run:

```bash
git remote add shipyard "<push URL shown in the app's Settings tab>"
git push shipyard main
```

Try it with the sample apps in `examples/`.

Your app must listen on `process.env.PORT`.

## How it works

```
 git push ──► bare repo ──post-receive hook──► POST /api/apps/:name/deploy
                                                     │
              clone ─► detect ─► install/build ─► start on random port
                                                     │ health check (TCP)
 browser ──► hello.localhost:8080 ──► proxy ──► routes[name] = port  (swap, then kill the old process)
```

| File | What it does |
|---|---|
| `src/server.js` | HTTP server: API, SSE, dashboard, reverse proxy |
| `src/deployer.js` | Build pipeline, process manager, health checks, rollbacks, crash restarts, scale-to-zero, AI fix pipeline |
| `src/ai.js` | AI providers (Gemini, Claude): prompt, JSON-schema output, response validation |
| `src/logs.js` | Log bus (ring buffer, subscribers, file persistence) |
| `public/` | Dashboard (vanilla JS, no build step) |

## Put it on the internet

Shipyard can run on a real server with your own domain, automatic HTTPS (via Caddy) and a password-protected dashboard:

```
https://shipyard.yourdomain.com      → dashboard
https://<app>.apps.yourdomain.com    → your apps
```

**[DEPLOY.md](DEPLOY.md)** walks through it step by step: a free Oracle Cloud VM or any $5 VPS, two DNS records, and a single setup script.

## Security notes

Shipyard runs code from git repos directly on this machine. It is meant for your own projects.

- It listens on loopback only (`127.0.0.1` / `::1`); on a server, Caddy is the only thing exposed
- In public mode the dashboard requires a password (Shipyard refuses to start without one), logins are rate limited, and sessions are signed HttpOnly/Secure cookies
- HTTPS certificates are only issued for the dashboard and apps that exist
- Deployed apps never receive Shipyard's own secrets (password, AI keys)
- Requests with an unexpected Host header are rejected, which blocks DNS rebinding
- API writes require an `x-shipyard: 1` header, so other websites can't trigger deploys (CSRF)
- AI patches can only write repo-relative paths (never `.git`, `node_modules` or anything outside the checkout), at most 5 files, and every fix is a normal git commit you can inspect or roll back
- With AI on, build logs and selected source files are sent to the chosen provider (Google or Anthropic)

## Roadmap

- [ ] Docker runtime (isolation, any language)
- [ ] CPU and memory graphs per app
- [x] Custom domains and automatic HTTPS
- [ ] GitHub webhooks
- [x] Login for the dashboard
