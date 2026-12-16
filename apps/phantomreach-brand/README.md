# Phantom Reach: brand, access gateway, container and Beam pod

`apps/phantomreach` is [PhantomReach](https://github.com/calesthio/PhantomReach) (AGPL-3.0), vendored **unmodified** (see its `UPSTREAM.md`).
This folder holds everything around it, so the vendored sources never change:

| File | What it is |
|---|---|
| `brand.json` | Product name, upstream commit and source link |
| `gateway/gateway.mjs`, `gateway/ssoToken.mjs` | The access gate and the signed-token format. The gate lets a request through only with a session it set after verifying a 60-second token that SmartVideo's servers signed (tests: `npm run test:phantomreach-gateway`) |
| `Dockerfile`, `start.sh` | Builds the upstream app and runs it behind the gateway in one container (build context: `apps/`) |
| `beam/app.py` | The Beam pod: `beam deploy apps/phantomreach-brand/beam/app.py:pod` |
| `proxy/` | The Netlify proxy that serves `phantomreach.smartvid.app` in front of the pod |
| `verify-upstream.mjs` | `npm run verify:phantomreach -- <upstream clone>` fails on any difference from upstream |

## Why a separate service behind a gateway

- Upstream is a Node server (Next.js 15 + SQLite) with root-relative URLs (`fetch("/api/…")`), so it cannot be part of the static site build,
  run in a Netlify function, or live under a path of the site. It runs on its **own origin**, a sibling subdomain of the sites
  (`phantomreach.smartvid.app`), the same way SmartAgentSDR does.
- Upstream has **no sign-in** and its Settings page stores API keys; audits spend Google and AI quota. So the public port is the gateway.
  Each site's server checks the Clerk session and the paid-access rule (Clerk Billing feature `smartvideo_full_access`, or `legacy_access`) and hands the
  browser a URL with a token signed for 60 seconds. The pod holds no Clerk keys, so **one pod serves both smartvid.app and go.smartvid.app**. The upstream
  server only listens on `127.0.0.1` inside the container.
- Upstream keeps one shared SQLite database per deployment. Everyone with access, on both sites, shares the same audit history and saved keys.
  Separate workspaces per person would need changes to upstream and are not done.

## Deploying

Step by step (secret, deploy, proxy, DNS, the two sites' variables, first-run checks): [`docs/PHANTOMREACH_DEPLOYMENT.md`](../../docs/PHANTOMREACH_DEPLOYMENT.md).
To run the image anywhere else (any host with a persistent disk, not Netlify), build from the `apps/` folder:

```bash
docker build -f apps/phantomreach-brand/Dockerfile -t phantomreach apps
docker run -p 3000:3000 -v phantomreach-data:/data \
  -e PHANTOMREACH_SSO_SECRET=<at least 32 random characters> \
  -e HOST_ORIGINS=https://smartvid.app,https://go.smartvid.app phantomreach
```

| Variable | Meaning |
|---|---|
| `PHANTOMREACH_SSO_SECRET` | Verifies the sign-in token and signs the session cookie. At least 32 characters; the same value as on the sites. Without it the gate answers 503 and lets nothing through |
| `HOST_ORIGINS` | Comma-separated origins that may frame the service |
| `/data` volume | The SQLite database and saved settings (`PHANTOM_REACH_HOME`). Without a volume, everything is lost on restart |
| `GOOGLE_PLACES_API_KEY`, `OPENAI_API_KEY`, … | Upstream's own data-source and AI keys (`apps/phantomreach/.env.example`). They can also be set in the service's Settings page |

## Updating upstream

1. Clone upstream at the new commit and replace the contents of `apps/phantomreach` with it, leaving out the paths listed in `UPSTREAM.md`.
2. Update the commit in `UPSTREAM.md` and `brand.json`.
3. `npm run verify:phantomreach -- <clone>`, then build and run the upstream tests in `apps/phantomreach` (`npm ci && npm run verify:local`).
