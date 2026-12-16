# Phantom Reach: brand, access gateway and container

`apps/phantomreach` is [PhantomReach](https://github.com/calesthio/PhantomReach) (AGPL-3.0), vendored **unmodified** (see its `UPSTREAM.md`).
This folder holds everything around it, so the vendored sources never change:

| File | What it is |
|---|---|
| `brand.json` | Product name, upstream commit and source link |
| `gateway/gateway.mjs` | The access gate: forwards a request only for a signed-in SmartVideo buyer (tests: `npm run test:phantomreach-gateway`) |
| `Dockerfile`, `start.sh` | Builds the upstream app and runs it behind the gateway in one container |
| `verify-upstream.mjs` | `npm run verify:phantomreach -- <upstream clone>` fails on any difference from upstream |

## Why a separate service behind a gateway

- Upstream is a Node server (Next.js 15 + SQLite) with root-relative URLs (`fetch("/api/…")`), so it cannot be part of the static site build,
  run in a Netlify function, or live under a path of the site. It runs on its **own origin**, a sibling subdomain of the site
  (for example `phantomreach.smartvid.app`), the same way SmartAgentSDR does. That keeps the Clerk session cookie (`__session`) sent to it.
- Upstream has **no sign-in** and its Settings page stores API keys; audits spend Google and AI quota. So the public port is the gateway.
  It verifies the Clerk session token and applies the same paid-access rule as the app (Clerk Billing feature `smartvideo_full_access`, or
  `legacy_access`), and fails closed when it cannot check. The upstream server only listens on `127.0.0.1` inside the container.
- Upstream keeps one shared SQLite database per deployment. Everyone with access shares the same audit history and saved keys.
  Separate workspaces per person would need changes to upstream and are not done.

## Deploying

Build from the repository root and run one container per site (each site has its own Clerk application):

```bash
docker build -f apps/phantomreach-brand/Dockerfile -t phantomreach .
docker run -p 3000:3000 -v phantomreach-data:/data \
  -e CLERK_PUBLISHABLE_KEY=pk_live_... -e CLERK_SECRET_KEY=sk_live_... \
  -e HOST_ORIGINS=https://smartvid.app phantomreach
```

| Variable | Meaning |
|---|---|
| `CLERK_PUBLISHABLE_KEY`, `CLERK_SECRET_KEY` | The **host site's** Clerk keys (the same ones its Netlify functions use) |
| `HOST_ORIGINS` | Comma-separated origins that may hold the session and may frame the service (the site's origin) |
| `/data` volume | The SQLite database and saved settings (`PHANTOM_REACH_HOME`). Without a volume, everything is lost on restart |
| `GOOGLE_PLACES_API_KEY`, `OPENAI_API_KEY`, … | Upstream's own data-source and AI keys (`apps/phantomreach/.env.example`). They can also be set in the service's Settings page |

Point the site at it with `VITE_PHANTOMREACH_URL=https://phantomreach.<site>` at build time (see `.env.example`). Until that is set, the
studio page says "not set up yet". The container needs a host with a persistent disk (not Netlify).

## Updating upstream

1. Clone upstream at the new commit and replace the contents of `apps/phantomreach` with it, leaving out the paths listed in `UPSTREAM.md`.
2. Update the commit in `UPSTREAM.md` and `brand.json`.
3. `npm run verify:phantomreach -- <clone>`, then build and run the upstream tests in `apps/phantomreach` (`npm ci && npm run verify:local`).
