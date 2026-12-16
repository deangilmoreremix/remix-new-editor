# Phantom Reach: brand, access gateway, container and Beam pod

`apps/phantomreach` is [PhantomReach](https://github.com/calesthio/PhantomReach) (AGPL-3.0), vendored **unmodified** (see its `UPSTREAM.md`).
This folder holds everything around it, so the vendored sources never change:

| File | What it is |
|---|---|
| `brand.json` | Product name, upstream commit and source link |
| `gateway/gateway.mjs`, `gateway/ssoToken.mjs` | The access gate and the signed-token format. The gate lets a request through only with a session it set after verifying a 60-second token that SmartVideo's servers signed (tests: `npm run test:phantomreach-gateway`) |
| `Dockerfile`, `start.sh`, `next.config.js` | Builds the upstream app and runs it behind the gateway in one container (build context: `apps/`). `next.config.js` wraps upstream's (see "Build-time adjustments") |
| `theme/build-theme.mjs`, `theme/theme.css` | The SmartVideo look for the vendored UI. The generator reads the vendored sources and writes `theme.css`; the gateway injects it into every page (`npm run test:phantomreach-gateway` fails if it is out of date) |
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

## The look (theme)

Upstream draws a light UI with a purple accent. `theme/theme.css` restyles it to the SmartVideo scheme (app `#050505`, panel `#0a0a0a`, card `#141414`, border `#27272a`, primary `#d9ff00`, Inter,
the repo's radii) **without editing the vendored sources**: the gateway serves it at `/_gate/theme.css` (behind the same session) and adds a `<link>` to the head of every HTML page.
It works in two layers: upstream's shadcn-style CSS variables (`--background`, `--primary`, ...) are set to the SmartVideo values, and every hard-coded light Tailwind color the vendored
sources use (`bg-white`, `text-slate-600`, the pastel badge pairs, the gradients) is remapped for the dark page. The generator finds those classes by scanning the sources, so after
updating upstream run `node apps/phantomreach-brand/theme/build-theme.mjs`; `--check` (part of `npm run test:phantomreach-gateway`) fails if a new light class has no mapping or the file is stale.
Not themed: the exported PDF / Word / PowerPoint / Excel reports (they use the colors set under Settings > Report Branding, whose default is upstream's purple).

## Build-time adjustments (the vendored folder is not edited)

- **PDF export:** upstream's PDF route fails in a production build ("Minified React error #31": Next's app router uses its own React 19 while upstream pins React 18 for the PDF renderer). The
  Dockerfile installs `react@19` and `next.config.js` serves `@react-pdf/renderer` as an external package. Verified in a browser: without it the route answers 500, with it a valid multi-page PDF.
- **Data folder:** upstream keeps its SQLite files (audits, saved keys) in `<working directory>/data`, and only the encryption key under `PHANTOM_REACH_HOME`. The Dockerfile links
  `/app/service/data` to `/data`, so everything lives on the mounted disk. Without it a restart would lose the audits and the saved keys while the key file survived.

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
| `/data` volume | The SQLite databases (audits, saved keys) and the encryption key. Without a volume, everything is lost on restart |
| `GOOGLE_PLACES_API_KEY`, `OPENAI_API_KEY`, … | Upstream's own data-source and AI keys (`apps/phantomreach/.env.example`). They can also be set in the service's Settings page |

## Updating upstream

1. Clone upstream at the new commit and replace the contents of `apps/phantomreach` with it, leaving out the paths listed in `UPSTREAM.md`.
2. Update the commit in `UPSTREAM.md` and `brand.json`.
3. `npm run verify:phantomreach -- <clone>`, then build and run the upstream tests in `apps/phantomreach` (`npm ci && npm run verify:local`).
