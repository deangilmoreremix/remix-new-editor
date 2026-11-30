# Deploying Media Hub (VidBee) on a VPS

> **Status:** written from the code and from local runs. It has **not** been executed on a real VPS (the build sandbox had no internet and no Docker). Treat the first deploy as a dry run and check the verification list at the end.

Media Hub needs one extra long-running process, the **VidBee host** (upstream VidBee's desktop main process served over HTTP, `apps/vidbee/apps/desktop/out-web/server.mjs`), plus the access gate that this app already contains. Everything runs on one machine; the host listens on `127.0.0.1:3300` and is reachable only through the gate.

```
browser ──https──▶ nginx ──▶ the app backend (Express, port 3001: Supabase sign-in + allowlist)
                              └─ /vidbee/* (after sign-in + allowlist) ──▶ VidBee host 127.0.0.1:3300
                                                                              ├─ yt-dlp / ffmpeg / ffprobe
                                                                              └─ /var/lib/vidbee (SQLite data + downloads)
```

## 1. Server

- Ubuntu 22.04/24.04 or Debian 12, **2 vCPU / 4 GB RAM minimum** (8 GB if you will run local speech-to-text on long videos), and a disk sized for your downloads (start at 80 GB; speech models need a few GB more).
- A domain pointing at the server, outbound internet (sites, model downloads, yt-dlp updates), inbound only 22, 80 and 443.

```bash
sudo ufw allow OpenSSH && sudo ufw allow 80,443/tcp && sudo ufw enable   # 3300 stays closed
sudo apt update && sudo apt install -y git nginx ffmpeg python3 build-essential certbot python3-certbot-nginx curl
curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash - && sudo apt install -y nodejs
sudo corepack enable                       # pnpm 11 is pinned by apps/vidbee/package.json
# yt-dlp: use the release binary (the apt version is usually too old for current sites)
sudo curl -fsSL https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp -o /usr/local/bin/yt-dlp && sudo chmod +x /usr/local/bin/yt-dlp
sudo useradd --system --create-home --shell /usr/sbin/nologin vidbee
sudo install -d -o vidbee -g vidbee /var/lib/vidbee/data /var/lib/vidbee/downloads
```

## 2. Get the code and build the host

```bash
sudo -u vidbee git clone <your repo url> /srv/app && cd /srv/app
sudo -u vidbee git checkout <your deploy branch>
sudo -u vidbee npm run vidbee:install      # pnpm install (Electron binary download is skipped)
sudo -u vidbee npm run vidbee:setup        # links the server's yt-dlp / ffmpeg / ffprobe / node into apps/vidbee/apps/desktop/resources
sudo -u vidbee npm run vidbee:build        # esbuild (main process) + Vite (renderer), base path /vidbee
```

## 3. Run the VidBee host (systemd)

`/etc/systemd/system/vidbee-host.service`:

```ini
[Unit]
Description=VidBee host (Media Hub backend)
After=network-online.target
Wants=network-online.target

[Service]
User=vidbee
WorkingDirectory=/srv/app/apps/vidbee/apps/desktop
Environment=NODE_ENV=production
Environment=VIDBEE_HOST=127.0.0.1
Environment=VIDBEE_PORT=3300
Environment=VIDBEE_BASE_PATH=/vidbee
Environment=VIDBEE_STATIC_DIR=out-web/renderer
Environment=VIDBEE_DATA_DIR=/var/lib/vidbee/data
Environment=VIDBEE_DOWNLOAD_DIR=/var/lib/vidbee/downloads
# Environment=VIDBEE_MAX_UPLOAD_MB=4096   # upload limit (this is the default)
ExecStart=/usr/bin/node out-web/server.mjs
Restart=on-failure
RestartSec=3

[Install]
WantedBy=multi-user.target
```

```bash
sudo systemctl daemon-reload && sudo systemctl enable --now vidbee-host
curl -s http://127.0.0.1:3300/health        # → {"ok":true}
```

The host has **no login of its own** and can browse server folders, change its download folder and run an AI agent. Never expose port 3300. (If you ever must, set `VIDBEE_ACCESS_TOKEN`; the host refuses to listen on a non-loopback address without one.)

## 4. Run the app backend (the access gate)

This app's gate is the Express backend: `backend/services/vidbeeProxy.js` checks the Supabase sign-in and the allowlist, sets an HttpOnly session cookie and streams `/vidbee/*` to the host.

```bash
cd /srv/app && sudo -u vidbee npm ci && cd backend && sudo -u vidbee npm ci
```

`/etc/vidbee-gate.env` (mode 600, owner root):

```bash
NODE_ENV=production
PORT=3001
SUPABASE_URL=https://<project>.supabase.co
SUPABASE_ANON_KEY=<anon key>
VIDBEE_WEB_URL=http://127.0.0.1:3300
VIDBEE_ALLOWED_USERS=<supabase user id or email>,<another>   # unset + production = nobody gets in
VIDBEE_SESSION_SECRET=<openssl rand -hex 32>                  # fixed, so sessions survive restarts
# plus whatever your existing backend already needs (see backend/README.md)
```

`/etc/systemd/system/app-backend.service`:

```ini
[Unit]
Description=App backend (includes the Media Hub gate)
After=network-online.target vidbee-host.service

[Service]
User=vidbee
WorkingDirectory=/srv/app/backend
EnvironmentFile=/etc/vidbee-gate.env
ExecStart=/usr/bin/node server.js
Restart=on-failure

[Install]
WantedBy=multi-user.target
```

Build the front end once (`npm run build` in `/srv/app`, needs about 6 GB of RAM: `NODE_OPTIONS=--max-old-space-size=6144`) and serve `dist/` with nginx. If your front end is hosted elsewhere (for example on Netlify), the page, `/vidbee/` and `/api/vidbee/session` must still share one origin for the cookie and the iframe, so route those two paths to this server from that origin; this setup has not been tested.

## 5. nginx and TLS

`/etc/nginx/sites-available/app` (replace the domain; upstream = the Express backend on 3001 and the built `dist/`):

```nginx
server {
  server_name app.example.com;
  client_max_body_size 4g;                 # browser file uploads (VidBee accepts up to VIDBEE_MAX_UPLOAD_MB, default 4096)

  location /vidbee/ {
    proxy_pass http://127.0.0.1:3001;
    proxy_http_version 1.1;
    proxy_buffering off;
    proxy_read_timeout 3600s;
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-Proto $scheme;
  }
  location /api/ {
    proxy_pass http://127.0.0.1:3001;
    proxy_http_version 1.1;
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-Proto $scheme;
  }
  location / {
    root /srv/app/dist;
    try_files $uri /index.html;
  }
}
```

```bash
sudo ln -s /etc/nginx/sites-available/app /etc/nginx/sites-enabled/ && sudo nginx -t && sudo systemctl reload nginx
sudo certbot --nginx -d app.example.com
sudo systemctl enable --now app-backend
```

The two `proxy_buffering off` / long `proxy_read_timeout` lines matter: VidBee pushes progress to the browser over a server-sent-events stream (`/vidbee/ipc/events`) that nginx would otherwise buffer or cut after 60 seconds.

## 6. First-run configuration (in the app)

1. Sign in with an allow-listed account and open **Media Hub**.
2. **Settings → Providers**: add your AI provider and key (used for summaries, translation and chat). The key is stored on the server and shared by every allowed user.
3. **Settings → Transcription**: pick a model; it downloads on first use.
4. Optional: **Settings → Cookies** for sites that need a login; set the download folder (default `/var/lib/vidbee/downloads`).

All allowed users share one library, queue, AI key and chat history.

## 7. Verify

```bash
systemctl is-active vidbee-host app-backend                       # both active
curl -s http://127.0.0.1:3300/health                         # {"ok":true}
curl -sI https://app.example.com/vidbee/ | head -1           # 401/403 when signed out (never 200)
ss -ltnp | grep 3300                                         # 127.0.0.1:3300 only
```

Then, signed in: add a URL → download → open the transcript → run an AI skill. Switch Light / Dark / System with the button in VidBee's title bar.

## 8. Operate

- **Update:** `git pull`, `npm run vidbee:install && npm run vidbee:build`, rebuild the app, then `systemctl restart vidbee-host app-backend`.
- **yt-dlp:** sites change often; VidBee can update its engine from Settings, or replace `/usr/local/bin/yt-dlp` and re-run `npm run vidbee:setup`.
- **Backups:** stop the host, copy `/var/lib/vidbee/data` (SQLite database + settings); downloads are plain files in `/var/lib/vidbee/downloads`.
- **Logs:** `journalctl -u vidbee-host -f`, `journalctl -u app-backend -f`.
- **Disk:** downloads and models grow without bound; monitor free space.

## 9. Security checklist

- Port 3300 is loopback only and not in the firewall.
- `VIDBEE_ALLOWED_USERS` is set to specific people. The host can read the server's folders and run an AI agent with tools, so only grant access to people you would give shell-level trust.
- Env files are mode 600; the AI provider key lives in the host's data directory, so protect backups.
- Keep the OS, Node and yt-dlp patched.

## 10. Docker instead of systemd (untested)

`apps/vidbee/apps/desktop/host/docker/` has a Dockerfile and a compose file that run the host with ffmpeg and yt-dlp, a `/data` volume and `VIDBEE_ACCESS_TOKEN` required. They were never built or run. If you use them, keep the gate on the same Docker network or host and point `VIDBEE_WEB_URL` at the container.
