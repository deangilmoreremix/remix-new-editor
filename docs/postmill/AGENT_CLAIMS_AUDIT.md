# Agent claims audit (what the upstream agents say they can do, against what this deployment does)

> Read-only audit of the pinned upstream snapshot (`vendor/postmill`, commit `21505377e1fd`) and of our patches 0001 to 0007 (patch 0008, AG-01, is covered in its own section at the end; the findings table below was written before it). Nothing was run against a live
> service: no agent was started with a customer AI key, nothing is deployed. "Works" below means "its code path needs nothing we removed", not "verified".

## Where the claims come from
- The supervisor and "flat" system prompts in `libraries/nestjs-libraries/src/chat/load.tools.service.ts` (capability list, scheduling rules).
- The four specialist prompts in `chat/agents/{content,media,analytics,ops}.agent.ts`.
- Each tool's own description in `chat/tools/*.ts` (37 tool files, also exposed to external MCP clients through the Public API key).
- The welcome message and a few settings texts in the frontend.

## What we removed or never built (the reason most claims fail)
- Patch 0001 never registers the 45 direct social-network providers (`SMARTVIDEO_ALLOWED_SOCIAL_PROVIDERS` is empty) and removes the three publishing workflows (`post-publish-*`, `autopost-process`, `missing-post-finder`). Publishing is meant to go through MuAPI only, behind an explicit approval.
- The MuAPI provider adapter for Postmill's ProviderKernel is **not built** (BLOCKERS #7). So the workspace has **no publish channels**. Since AG-01 (patch 0008) it can hold read-only `muapi-<platform>` channel rows that `integrationList` lists (see "AG-01" at the end).

## Findings
| Claim in the agent text | Depends on | Status here |
|---|---|---|
| "Schedule posts to connected channels now or in the future" (flat prompt, ops specialist, `schedulePostTool` with type `schedule` / `now`) | a registered social provider, then a publish workflow | **False.** No channel exists, so `integrationList` is empty and `schedulePostTool` throws "Integration not found". If a channel is ever added without the adapter, `createPost` still saves the row and `startWorkflow` sends events that nothing handles: the post would sit as queued, never published, and the agent would report success. |
| "publish now" (type `now`) | same | **Misleading.** It only sets the date to now; nothing publishes. |
| "List the connected channels (integrationList)", "how many channels are configured" | `Integration` rows | **AG-01: now lists the customer's MuAPI-connected accounts** (from the sync, see the end of this file). Before AG-01: an empty list. |
| Analytics: overview, best time, recommendations, per-post metrics, competitor watchlist | synced analytics from social providers (collection jobs also need Inngest) | **Nothing to report** until the MuAPI adapter supplies data. Not a false claim in code, but the specialist will promise it. |
| Comments inbox and reply ("list and reply to synced social comments") | synced comments from social providers | **Empty inbox**; reply has nothing to reply to. |
| Campaigns: create, update, dashboard, tag | database only | **Works** (planning data only). |
| Posts/calendar: list, get, reschedule, delete, approve drafts | database only | **Works**, but "reschedule" and "approve" change planning data only; no post is ever sent. The calendar can label items "scheduled". |
| Generate images and videos (`generateImageTool`, `generateVideoTool`, media studios) | a registered media/AI provider with a customer-owned key | **Conditional.** Upstream's own media providers stay registered (only social is gated), so generation runs through whichever customer key is configured, not through MuAPI. Confirm that is acceptable; it bypasses our "MuAPI generates paid media" rule. |
| Generate post content, brand memory, RAG, research generator | customer OpenAI key (and the pgvector fix in patch 0002) | **Conditional** on the key being set. The AI Designer and Agent stay gated until then. |
| "Free stock search (photos/videos)" | `PEXELS_API_KEY`, `PIXABAY_API_KEY`, ... set in the Postmill service environment | **Conditional.** It does not use SmartVideo's Pexels/Pixabay/Openverse proxy; the shared service needs its own keys. Our added tools (`tools/stock.ts`) do use the proxy and Openverse. |
| Files library search, upload from URL, Designer | storage and database | Works locally; not exercised with a real agent. |
| "I am your Postmill agent", "Postmill supervisor/specialist" (prompts) | text only | Still says Postmill inside the model prompts; the visible greeting is renamed (patch 0007 brand layer). Harmless but inconsistent. |
| "Outward tools ask for confirmation when ui mode is true" | model behaviour, plus `ToolFirewallService` and, in chat apps, `CommsConfirmationGate` | **Not enforced by the schedule tool in the web UI.** It is an instruction to the model. The hard stops are (a) no channel and (b) no publish workflow. Our own tools (`agent-tools`) carry their own approval gate; upstream's do not. |
| Chat-app agents (Slack, Telegram, Discord, Matrix, LINE) with a YES/NO confirmation | comms providers, feature flag `comms` (on unless `DEV_DISABLE_COMMS`) | Registered by default. Needs a customer to connect a chat app; confirmation is enforced by the tool in that surface. Decide whether to switch it off for now. |
| "MCP server, see Settings >> Public API" | Public API key | Exposes the same tools to any MCP client. Same limits as above. |
| Autopost description: "Postmill will publish new items for you" (RSS) | `autopost-process` workflow | **False here** (workflow removed). Left unchanged on purpose; renaming it would put the claim in SmartSocial's name. |
| Greeting: "I can schedule posts to your channels" | text only | **Fixed**: now says it plans posts on the calendar and nothing is published until approved (every language). |

## What SmartVideo's own agent tools add (`services/postmill/agent-tools`)
Bulk Create plan and render plan, one paid MuAPI generation (quote first, approval required), Postmill draft from a finished video (never sent), planning-only campaign
and entries, publish a draft only with an explicit approval, saved business profiles and discovery campaigns (read-only), Openverse/Pexels/Pixabay search. They are loaded
only when `SMARTVIDEO_AGENT_TOOLS_MODULE` is set; the composition root that binds them to live services is not deployed.

## Recommended fixes (not done)
1. Build the MuAPI adapter (BLOCKERS #7) so channels, publishing and analytics exist, always behind the approval gate; until then
2. add a patch that rewrites the supervisor/ops/flat prompts: remove "schedule/publish now" promises and the `now` option, say "plan on the calendar; publishing happens only through an approved action", and stop telling the model to call channels "connected";
3. decide on upstream media providers (keep with customer keys, or route through MuAPI);
4. decide on the chat-app (comms) providers;
5. run a real agent session with a customer key and compare each claim above with what the tool returns.

## AG-01 findings (patch 0008, 2026-12-17): `integrationList` now lists the customer's MuAPI accounts
- **Source of the list:** the `Integration` table, filled by `POST /smartvideo/channels/sync` from a snapshot the host page's browser reads from MuAPI with the customer's own key and hands over the existing bridge. The original tool and `IntegrationService` are untouched. `platform` reads `muapi-<platform>`.
- **Client-asserted:** the backend cannot check the list against MuAPI (the key never leaves the browser; remix never stores it). Anything a signed-in customer's browser reports is accepted for that customer's organisation (strict body validation, platform allow-list, at most 200 accounts, permission `channels:create`, organisation from the session only). Worst case a customer misleads their own agent.
- **Staleness:** as fresh as the last sync (page load, at most once per 5 minutes per browser). A failed read (`no_key`, 401/403, 429, other) keeps the previous rows; only a successful read (`ok`, `empty`) adds, renames or soft-deletes. Rows reappear with the same id when an account comes back.
- **Still false or misleading:** the agent prompts still say "schedule posts to connected channels": the channels exist as rows, but no provider is registered and no publish workflow exists, so scheduling to one answers 404 "Unknown integration: muapi-<platform>". Calendar/composer channel pickers (`/integrations/list`) still show none (rows with an unregistered provider are filtered). Analytics and comments still have nothing to report.
- **Unregistered-provider risk:** checked, no code change needed (details in `evidence/ag-01/README.md`): unchecked lookups skip unknown providers, checked lookups answer a clean 404, token refresh never selects the rows, 23 read endpoints plus per-row endpoints and the dashboard, calendar, agents, posts and settings pages worked with synced rows present.
- **Unverified:** live MuAPI response, real Clerk/broker SSO, the iframe path, the host pages in a real deployment, an agent run with an AI key, the Inngest sweeps. A customer may disable a synced channel in Postmill; the next sync restores the MuAPI-derived flag.
