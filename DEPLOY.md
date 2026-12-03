# Running Shipyard on a real server

This guide puts Shipyard on the internet with your own domain and HTTPS:

```
https://shipyard.yourdomain.com          → the dashboard (password protected)
https://hello.apps.yourdomain.com        → an app you deployed
```

Expect about 30–45 minutes the first time. You need:

- a domain you control (the examples use `yashasshetty.me`)
- a Linux server (Ubuntu 22.04 or 24.04)
- an SSH key on your laptop

---

## 1. Get a server

**Free option: Oracle Cloud "Always Free"**
1. Sign up at **oracle.com/cloud/free**. A card is needed to verify you; Always Free resources aren't charged.
2. **Create a VM instance** with image **Canonical Ubuntu 24.04** and shape **VM.Standard.A1.Flex** (ARM; 1–4 OCPU and 6–24 GB RAM are within the free limits).
   If you see "out of capacity", try another availability domain or try again later. The small **VM.Standard.E2.1.Micro** (1 GB RAM) also works for a few apps.
3. Upload your SSH **public** key when it asks.
4. Open the web ports: **Networking → Virtual Cloud Networks → your VCN → Security Lists → Default → Add Ingress Rules**:
   source `0.0.0.0/0`, TCP, destination ports **80** and **443**.
5. Note the instance's **public IP address**.

**Paid option:** any $4–6/month VPS (DigitalOcean, Hetzner, Vultr, Linode) running Ubuntu 24.04 works the same way. Their firewalls usually allow 80/443 already.

## 2. Point your domain at the server

In the DNS settings where you bought your domain, add two **A records**:

| Type | Name / Host | Value |
|---|---|---|
| A | `shipyard` | your server's IP |
| A | `*.apps` | your server's IP |

This doesn't affect your existing website at the root domain. DNS can take a few minutes (sometimes up to an hour) to update. To check, run `ping shipyard.yashasshetty.me`, which should show your server's IP.

## 3. Run the installer

SSH into the server (Oracle's default user is `ubuntu`; many VPS providers use `root`):

```bash
ssh ubuntu@YOUR_SERVER_IP
```

Then run the one-line installer. It asks for your two domains and a password, and checks your DNS:

```bash
curl -fsSL https://raw.githubusercontent.com/Yashasshetty21/Shipyard/main/deploy/install.sh | bash
```

If you'd rather read the scripts before running them (always a good habit):

```bash
curl -fsSLO https://raw.githubusercontent.com/Yashasshetty21/Shipyard/main/deploy/install.sh
less install.sh      # it downloads and runs deploy/setup.sh, which does the actual setup
bash install.sh
```

It installs Node.js, git, Python and Caddy (for HTTPS), creates a `shipyard` user, sets up a service that starts on boot, opens ports 80/443, and **prints your dashboard password**. Save that password in your password manager.

Open **https://shipyard.yashasshetty.me** and sign in. The first visit can take a few seconds while Caddy gets the HTTPS certificate.

## 4. Deploy your first app

**From a Git URL:** in the dashboard click **New app**, give it a name and a public repo URL. It goes live at `https://<name>.apps.yashasshetty.me`.

**With `git push` from your laptop:** let your laptop SSH in as the `shipyard` user (once):

```bash
# on the server
sudo mkdir -p /home/shipyard/.ssh
sudo cp ~/.ssh/authorized_keys /home/shipyard/.ssh/
sudo chown -R shipyard:shipyard /home/shipyard/.ssh
sudo chmod 700 /home/shipyard/.ssh && sudo chmod 600 /home/shipyard/.ssh/authorized_keys
```

Then copy the push commands from the app's **Settings** tab, which look like this:

```bash
git remote add shipyard "shipyard@shipyard.yashasshetty.me:/home/shipyard/shipyard/data/repos/hello.git"
git push shipyard main
```

## 5. Optional: turn on the AI deploy doctor

```bash
sudo -u shipyard nano /home/shipyard/shipyard/.env    # add GEMINI_API_KEY=...
sudo systemctl restart shipyard
```

## Everyday commands (on the server)

| Task | Command |
|---|---|
| See Shipyard's logs | `sudo journalctl -u shipyard -f` |
| Restart Shipyard | `sudo systemctl restart shipyard` |
| Update to the latest version | run the installer again; it keeps your `.env` and password |
| Change the password | edit `SHIPYARD_PASSWORD` in `/home/shipyard/shipyard/.env`, then restart |
| Caddy / HTTPS logs | `sudo journalctl -u caddy -f` |

## How the pieces fit

```
Internet ──443──► Caddy (HTTPS, certificates)
                    │  asks /api/caddy/ask before issuing a certificate
                    ▼
              Shipyard on 127.0.0.1:8080 (never exposed directly)
                    │  Host: shipyard.…  → dashboard (login required)
                    │  Host: <app>.apps.… → proxy to that app (wakes it if asleep)
                    ▼
              your apps on random local ports
```

## Security notes

- Shipyard refuses to start in public mode without a password of at least 12 characters.
- Logins are rate limited (5 wrong attempts locks that IP out for 15 minutes). Sessions are signed cookies (HttpOnly, Secure, SameSite=Lax).
- Shipyard listens only on `127.0.0.1`. Everything from outside comes through Caddy.
- Apps never receive Shipyard's own secrets (`SHIPYARD_*` and AI keys are removed from their environment).
- **Apps are not sandboxed:** they run as the `shipyard` user and can read that user's files. Only deploy code you trust. Isolating apps with Docker is on the roadmap.
