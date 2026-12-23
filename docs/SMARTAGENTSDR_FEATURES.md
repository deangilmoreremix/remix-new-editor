# SmartAgentSDR feature coverage

SmartAgentSDR is the open-source AgentSDR (Kandid-ai/AgentSDR, MIT) at commit `0eb81a2` (2026-12-17), vendored **unmodified** in `apps/agentsdr` (checked
byte-for-byte against upstream; our changes are the build-time layers in `host/` and `brand/`, and the Beam files). This page lists every upstream feature,
what it needs, and what we changed. "Not exercised" means the code is upstream's and unchanged but has not been run against a live account here. The section "What was tested, and how" at the end says exactly what was run.

Legend: **Works** = same as upstream, tested here. **Needs you** = works once the customer (or you) supplies the account or key. **Changed** = deliberately different.
**Extra setup** = needs something we do not deploy by default.

## Added in the upgrade to `0eb81a2`
Meetings page (Google Calendar, Fathom recordings and AI call notes), several pipelines with owners, deal fields and days in stage, lead tasks and next steps,
the Call requested stage and customer WhatsApp groups. Each member connects their own Google Calendar or Fathom in Settings; WhatsApp groups need the call worker,
which is not deployed. The database migrations were run against a copy of the old schema; none of these features was exercised against a live account.
Tooltips on menu items, buttons, tabs, filters and fields are our host layer (`apps/agentsdr/host/overlay/src/components/help`).

## Leads and data
| Feature | Status |
|---|---|
| People and companies, one record per person, custom fields, search and filters | **Works** (tested on a fresh database and with demo data) |
| CSV and XLSX import with merge fields, Do Not Contact across every channel | **Works** (CSV and XLSX import tested as a fresh customer) |
| Tables: enrichment from 17 providers (Apollo, Hunter, Lusha, Findymail, ZeroBounce and more), AI columns, HTTP columns, formulas | **Needs you** for the providers (each customer's keys). **Works** for formula columns: tested in the production image layout (`HELLO WORLD` computed), which needs the pinned `lodash`/`moment`/`formulajs` files the build now includes |

## Channels
| Feature | Status |
|---|---|
| Email sequences from your own mailboxes (Google Workspace service account), merge fields, sending windows, daily limits, inbox, Gmail reply sync | **Needs you** (a Google Workspace service account per customer; not exercised against a live mailbox) |
| LinkedIn invites and messages, follow-ups after acceptance, daily limits, search, webhooks | **Needs you** (Unipile). Connecting an account opens Unipile's wizard in a **new tab** when the app is framed (**Changed**; Unipile advises against framing it) |
| WhatsApp chats and message campaigns through Unipile | **Needs you** (Unipile) |
| WhatsApp calls dialed from the app, recorded and transcribed | **Extra setup**: customers install the Call Recorder Chrome extension, built into the image and downloaded from the app (it is patched for this address and for running in a frame: **Changed**). Recordings need a Cloudflare R2 bucket |
| AI voice agent calls, AgentSDR's own WhatsApp messaging (no Unipile), answering incoming calls, linking numbers | **Extra setup**: needs the call worker, a separate service (`Dockerfile.call-worker`); **not deployed by default** |

## AI CRM
| Feature | Status |
|---|---|
| Action required queue: every reply read, classified with its reason, drafted answer, approve and send in one click | **Works** (screens tested with demo data); AI needs each customer's OpenRouter key |
| Pipeline board, follow-up sequences, auto follow-ups, knowledge base, per-sequence auto-send | **Works** (sequences and pipeline tested with demo data) |
| Analytics: replies, positive replies, meetings, customers by channel and over time | **Works** |

## Platform
| Feature | Status |
|---|---|
| MCP server and OAuth 2.1 for Claude, Claude Code and other MCP clients | **Works after a SmartVideo session** (**Changed**: there is no login, so the person must have opened SmartAgentSDR in that browser first) |
| Public API with API keys (`/api/v1`) | **Works** (keys are created in Settings; unchanged) |
| Organizations with roles and teams | **Works** inside a workspace |
| Invitations to join a workspace | **Not offered**: each customer has one private workspace (**Changed**, open decision) |
| Per-organization sending rules, AI provider settings, Langfuse tracing, Cloudflare R2, Resend | **Needs you** (each organization's own keys, in Settings) |
| Scheduled jobs (sending, follow-ups, workers) run inside the app, no cron service needed | **Works**, but they pause while the pod is scaled to zero (see the deployment guide) |

## Deliberately different from upstream
| Upstream | SmartAgentSDR |
|---|---|
| Email + password sign-in, sign-up, password reset, "Continue with Google", first-run setup | **None of these exist.** Customers open it from SmartVideo with their own account, and access follows what they bought (`host/README.md`) |
| Public demo mode | Not used |
| Docker Compose / Dokploy self-hosting | Replaced by one Beam pod (`beam/app.py`) |
| Name and logo text "AgentSDR" | Shown as "SmartAgentSDR" at build time (`brand/README.md`); credit to upstream is kept |

## Known limits of running inside SmartVideo
- The app is shown in an iframe, so anything that opens a browser permission prompt or a Picture-in-Picture window (WhatsApp pickup alerts, the call window) may behave differently than upstream's full page. **Not verified here.**
- Opening the app in its own tab does not sign you in (there is no login there); open it from SmartVideo.

## What was tested, and how
Run locally against a disposable Postgres 16, using the **same layout the Docker image copies** (Next standalone output + static + public + db + the two scripts), `NODE_ENV=production`, with the build-time layers applied. Customers signed in through the real SSO exchange (a fresh customer, not the seeded one).

| Check | Result |
|---|---|
| Customer features that need no outside account (leads, companies, import, tables with formulas, sequences, pipeline, knowledge base, saved views, API keys, `/api/v1`, MCP, settings pages) | 36 of 37 passed in the first run; the remaining one (formula column) was a timing problem in the test and passed when checked directly |
| Upstream's own test suite (`bun test --conditions=react-server`) | 1645 pass, 0 fail |
| Tenancy proof between two SSO customers (`scripts/e2e/tenancy-isolation.ts`: 124 reads, 111 writes, 67 pages, 5 public API calls as customer B against customer A's data) | No data from A reached B. One page was flagged (`/settings/whatsapp-connection`, marker `google.com`); a fresh customer's copy of that page contains no such text, so it is a false match on a short domain string. Lines marked "row unchanged" mean a 2xx answer that changed nothing |
| Standalone image layout boots with only the files the Dockerfile copies | Yes; the formula libraries are included |
| Host tests (build-time layers, SSO, brand cookie, gates) | All pass in both repos |

**Found and fixed:** a mutation (save, create, delete) from the browser is refused with `INVALID_ORIGIN` when the app sits behind the proxy, because the origin the browser sends (`agentsdr.smartvid.app`) is not the host the pod sees. The build-time layer now also accepts the app's own public address (`BETTER_AUTH_URL`). The patch applies and its check passes; it has **not** been exercised behind the real proxy, so confirm one save from SmartVideo after the redeploy. Until the pod is rebuilt and redeployed this fix is not live.

**Dependencies:** nothing is missing from the repo. The one outside dependency is `xlsx`, which upstream installs from `cdn.sheetjs.com`; the image build needs that host reachable (the Beam build reached it).

**Not tested here, and why:** real sign-in from SmartVideo, the Netlify proxy, and the Beam image under real traffic (none exist in this sandbox); anything that needs a customer's own account (mailbox sending and Gmail sync, Unipile LinkedIn and WhatsApp, OpenRouter AI drafting and enrichment keys, Cal.com, Cloudflare R2, Resend); the call worker, voice agent and Chrome extension (not deployed).
