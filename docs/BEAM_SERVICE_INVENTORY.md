# Beam Service Inventory

> **Live state as of 2026-12-17 (supersedes the older tables below where they differ).** Run `npm run beam:status` for the current list.
> 12 active service names, 15 active versions: agentsdr v3, decroche v8, director-backend v3, director-db v1, openchatcut v5 (always on), opengrab-worker v4 (port 8000, not 8080),
> smartvid-downloader v11, smartvid-vidbee-gate v5 (+ v1, v2, v3 still active), smartvideo-personalization-discovery v11, smartvideo-smartsales-ai v8, smartwarmupai-backend v6, videoagent-backend v1.
> The machine-readable list is `deploy/beam-manifest.json`; sizes and costs are in `docs/BEAM_COST_BASELINE.md`.


Repository: https://github.com/deangilmoremix/remix-new-editor
Branch: develop
Production environment: https://smartvid.app/, https://go.smartvid.app/
Beam workspace: c5880882-d0df-4abf-99df-d2febbc5d8a0 (name: 6004c5)
Beam CLI version: 0.2.243
Beam SDK version: 0.1.302
Last audit: 2026-12-09

## Services in this repository

| Application | Deployment | Version | Backend URL | Frontend | Status |
|---|---|---|---|---|---|
| smartvid-vidbee-gate | 84aaab03-aff8-4ab6-9015-40ed72c88a40 | v5 | https://84aaab03-aff8-4ab6-9015-40ed72c88a40-8080.app.beam.cloud | smartvid.app, go.smartvid.app | Operational |
| smartvid-downloader | e730558b-d0ff-491f-9b5e-9ef01a35568a | v11 | https://e730558b-d0ff-491f-9b5e-9ef01a35568a-3000.app.beam.cloud | smartvid.app (via gate) | Operational |
| director-backend | c45ce665-1371-4ec7-ad23-90df461c44f5 | v3 | https://c45ce665-1371-4ec7-ad23-90df461c44f5-8000.app.beam.cloud | smartvid.app | Operational |
| smartwarmupai-backend | 2a5e8fff-4d28-4cde-a137-cfd282783fb0 | v6 | https://2a5e8fff-4d28-4cde-a137-cfd282783fb0-8080.app.beam.cloud | smartvid.app | Operational |
| agentsdr | 8efc8c9e-c4b2-47e8-8d10-23420e6bd74f | v3 | https://8efc8c9e-c4b2-47e8-8d10-23420e6bd74f-3000.app.beam.cloud | agentsdr.smartvid.app | Operational |

## Services in same Beam workspace, not in this repository

| Application | Deployment | Version | Backend URL | Status | Notes |
|---|---|---|---|---|---|
| smartvideo-personalization-discovery | 1268bf7c-4818-4138-820f-9eff6e653327 | v11 | https://1268bf7c-4818-4138-820f-9eff6e653327-8080.app.beam.cloud | Operational | No source code in this repo; may belong to OpenHiggsBolt |
| opengrab-worker | a3523103-96b7-4d7e-92ac-53121050c015 | v4 | https://a3523103-96b7-4d7e-92ac-53121050c015-8080.app.beam.cloud | Port not available | No source code in this repo; may belong to OpenHiggsBolt |

## Service details

### smartvid-vidbee-gate

- **Feature:** SmartVidDownloader gate — sign-in check + proxy to downloader pod
- **Source directory:** backend/beam-gate/
- **Backend entry point:** backend/beam-gate/app.py:pod
- **Beam deployment name:** smartvid-vidbee-gate
- **Deployment ID:** 84aaab03-aff8-4ab6-9015-40ed72c88a40
- **Active version:** v5
- **Endpoint URL:** https://84aaab03-aff8-4ab6-9015-40ed72c88a40-8080.app.beam.cloud
- **Health endpoint:** GET /health → {"status":"ok"}
- **Required secrets:** VIDBEE_GATE_TOKEN, VIDBEE_SESSION_SECRET, VIDBEE_WEB_URL, SUPABASE_URL, SUPABASE_ANON_KEY, SUPABASE_JWT_SECRET
- **CPU:** 1, **Memory:** 1024MB
- **Autoscaling:** keep_warm_seconds=120 (scales to zero after 2 minutes idle)
- **Persistent storage:** None (stateless proxy)
- **Frontend caller:** smartvid.app, go.smartvid.app via Netlify _redirects
- **API gateway/proxy:** Netlify edge function vidbee-guard.js runs first, then Netlify _redirects forwards to Beam
- **Authentication:** SmartVideo sign-in token (Supabase JWT verified with SUPABASE_JWT_SECRET); guests refused
- **Operational status:** Operational (health check passes)
- **Notes:** Redeployed v5 on 2026-12-09 to update VIDBEE_WEB_URL to new downloader pod. Old v4 stopped.

### smartvid-downloader

- **Feature:** SmartVidDownloader (upstream VidBee web app) — video downloading, transcription, AI processing
- **Source directory:** apps/vidbee/
- **Backend entry point:** backend/beam-gate/downloader_app.py:pod
- **Beam deployment name:** smartvid-downloader
- **Deployment ID:** e730558b-d0ff-491f-9b5e-9ef01a35568a
- **Active version:** v1
- **Endpoint URL:** https://e730558b-d0ff-491f-9b5e-9ef01a35568a-3000.app.beam.cloud
- **Health endpoint:** None public (refuses requests without VIDBEE_GATE_TOKEN; returns "Open this app from the host app.")
- **Required secrets:** VIDBEE_GATE_TOKEN (shared with gate)
- **CPU:** 2, **Memory:** 4Gi
- **Autoscaling:** keep_warm_seconds=120 (scales to zero after 2 minutes idle)
- **Persistent storage:** DurableDisk "smartvid-data" 10Gi at /data
- **Frontend caller:** smartvid.app via gate proxy
- **Authentication:** VIDBEE_GATE_TOKEN in x-vidbee-gate header; only accessible through gate
- **Operational status:** Operational (rejects unauthenticated requests as designed)
- **Notes:** Deployed on 2026-12-09 (version 11). Previously missing from active Beam deployments — code existed but no active deployment. VIDBEE_WEB_URL on gate updated to point to new pod address. Gate redeployed to v5. Netlify _redirects updated to new gate URL.

### director-backend

- **Feature:** VideoDB Director backend — AI video direction, media processing, agent execution
- **Source directory:** apps/director/
- **Backend entry point:** apps/director/beam/app.py:pod
- **Beam deployment name:** director-backend
- **Deployment ID:** c45ce665-1371-4ec7-ad23-90df461c44f5
- **Active version:** v3
- **Endpoint URL:** https://c45ce665-1371-4ec7-ad23-90df461c44f5-8000.app.beam.cloud
- **Health endpoint:** GET /health → {"status":"ok","timestamp":"..."} (port 8000)
- **Required secrets:** DIRECTOR_GATE_SECRET, OPENAI_API_KEY, SERVER_SECRET_KEY
- **CPU:** 1, **Memory:** 2Gi
- **Autoscaling:** Not kept warm (scales to zero immediately, cold-starts on next request)
- **Persistent storage:** DurableDisk "director-data" 5Gi at /data
- **Frontend caller:** smartvid.app via Netlify DIRECTOR_API_URL
- **Authentication:** Gate.py refuses unsigned requests; Netlify forwards only buyer's signed requests
- **Operational status:** Operational (health check passes)
- **Notes:** Not kept warm by design — cold-starts on buyer request.

### smartwarmupai-backend

- **Feature:** SmartWarmupAI / Warmbly — email warmup engine, scheduling, inbox processing
- **Source directory:** apps/smartwarmupai-brand/
- **Backend entry point:** apps/smartwarmupai-brand/beam/app.py:pod
- **Beam deployment name:** smartwarmupai-backend
- **Deployment ID:** 2a5e8fff-4d28-4cde-a137-cfd282783fb0
- **Active version:** v6
- **Endpoint URL:** https://2a5e8fff-4d28-4cde-a137-cfd282783fb0-8080.app.beam.cloud
- **Health endpoint:** GET /health → {"status":"ok"}
- **Required secrets:** KMS_LOCAL_MASTER_KEY, CREDENTIALS_ENCRYPTION_KEY, AUTH_SECRET, PORTAL_EDGE_TOKEN, INTERNAL_API_TOKEN, POSTGRES_APP_PASSWORD, CLERK_ISSUER, CLERK_SECRET_KEY, CLERK_AUTHORIZED_PARTIES
- **CPU:** 2, **Memory:** 4Gi
- **Autoscaling:** Not kept warm (scales to zero immediately, cold-starts on next request)
- **Persistent storage:** DurableDisk "smartwarmupai-data" 20Gi at /data
- **Frontend caller:** smartvid.app via Netlify /smartwarmupai-api/* redirect
- **Authentication:** Clerk SSO only; verified email gets account on first visit; SmartVideo full access checked on every request
- **Operational status:** Operational (health check passes after CLERK_SECRET_KEY fix)
- **Notes:** CLERK_SECRET_KEY updated from production Clerk environment on 2026-12-09. CLERK_ISSUER and CLERK_AUTHORIZED_PARTIES also set.

### agentsdr

- **Feature:** SmartAgentSDR — sales agent backend, lead enrichment, campaign management
- **Source directory:** apps/agentsdr/
- **Backend entry point:** apps/agentsdr/beam/app.py:pod
- **Beam deployment name:** agentsdr
- **Deployment ID:** 8efc8c9e-c4b2-47e8-8d10-23420e6bd74f
- **Active version:** v3
- **Endpoint URL:** https://8efc8c9e-c4b2-47e8-8d10-23420e6bd74f-3000.app.beam.cloud
- **Health endpoint:** GET /health → redirects to /sign-in (app running, auth required)
- **Required secrets:** BETTER_AUTH_SECRET, INTEGRATION_CREDENTIALS_KEY, UNSUBSCRIBE_SECRET, SMARTAGENTSDR_SSO_SECRET, SMARTAGENTSDR_OPERATOR_EMAILS
- **CPU:** 2, **Memory:** 4Gi
- **Autoscaling:** Not kept warm (scales to zero immediately, cold-starts on next request)
- **Persistent storage:** DurableDisk "agentsdr-data" 20Gi at /data
- **Frontend caller:** agentsdr.smartvid.app (direct browser access)
- **Authentication:** SmartVideo single sign-on (Clerk)
- **Operational status:** Operational (app responds, sign-in redirect works)
- **Notes:** Scheduled jobs run inside the app; scales to zero when idle means scheduled jobs won't run while scaled down.

## Cost optimization

All services in this repository are configured with:
- **No GPU** (CPU only)
- **keep_warm_seconds not set** or set to 120 seconds (scale to zero when idle)
- **Maximum 1 replica** per service
- **Minimum 0 replicas** (scale to zero)

Services that run on demand: director-backend, smartwarmupai-backend, agentsdr, smartvid-vidbee-gate, smartvid-downloader
Services that scale to zero: All of the above (keep_warm_seconds=120 or unset)

## Secrets in Beam workspace

35 secret names configured. Key secrets by service:

| Service | Secret names |
|---|---|
| smartvid-vidbee-gate | VIDBEE_GATE_TOKEN, VIDBEE_SESSION_SECRET, VIDBEE_WEB_URL, SUPABASE_URL, SUPABASE_ANON_KEY, SUPABASE_JWT_SECRET |
| smartvid-downloader | VIDBEE_GATE_TOKEN |
| director-backend | DIRECTOR_GATE_SECRET, OPENAI_API_KEY, SERVER_SECRET_KEY |
| smartwarmupai-backend | KMS_LOCAL_MASTER_KEY, CREDENTIALS_ENCRYPTION_KEY, AUTH_SECRET, PORTAL_EDGE_TOKEN, INTERNAL_API_TOKEN, POSTGRES_APP_PASSWORD, CLERK_ISSUER, CLERK_SECRET_KEY, CLERK_AUTHORIZED_PARTIES |
| agentsdr | BETTER_AUTH_SECRET, INTEGRATION_CREDENTIALS_KEY, UNSUBSCRIBE_SECRET, SMARTAGENTSDR_SSO_SECRET, SMARTAGENTSDR_OPERATOR_EMAILS |

Unused: VIDBEE_ALLOWED_USERS (no longer read by gate per README), BETA9_POSTGRES_D* (4 secrets, legacy)

## Durable disks

| Disk name | Size | Mount path | Created | Service |
|---|---|---|---|---|
| smartvid-data | 10Gi | /data | Nov 22 2026 | smartvid-downloader |
| smartwarmupai-data | 20Gi | /data | Nov 25 2026 | smartwarmupai-backend |
| agentsdr-data | 20Gi | /data | 6 days ago | agentsdr |
| director-data | 5Gi | /data | 4 days ago | director-backend |
