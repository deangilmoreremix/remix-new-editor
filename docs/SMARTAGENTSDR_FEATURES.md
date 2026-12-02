# SmartAgentSDR feature coverage

SmartAgentSDR is the open-source AgentSDR (Kandid-ai/AgentSDR, MIT) at commit `968a4c4`, vendored **unmodified** in `apps/agentsdr` (checked
byte-for-byte against upstream; our changes are the build-time layers in `host/` and `brand/`, and the Beam files). This page lists every upstream feature,
what it needs, and what we changed. "Not exercised" means the code is upstream's and unchanged but has not been run against a live account here.

Legend: **Works** = same as upstream, tested here. **Needs you** = works once the customer (or you) supplies the account or key. **Changed** = deliberately different.
**Extra setup** = needs something we do not deploy by default.

## Leads and data
| Feature | Status |
|---|---|
| People and companies, one record per person, custom fields, search and filters | **Works** (tested on a fresh database and with demo data) |
| CSV and XLSX import with merge fields, Do Not Contact across every channel | **Works** (CSV import tested through the UI; XLSX uses the same code) |
| Tables: enrichment from 17 providers (Apollo, Hunter, Lusha, Findymail, ZeroBounce and more), AI columns, HTTP columns, formulas | **Needs you** (each customer's provider keys; the formula sandbox is upstream's; not exercised in the production image) |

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
