# Video Pages schema and API contract, remix-new-editor (Task 07 part 3)

Status: read-only review of the migrations and code. Nothing here was applied to any database. Both repositories share ONE production Supabase project, so the single canonical hardening SQL is written by the OpenHiggsBolt side in `docs/video-pages/pending-migrations/` (not in this repository's `supabase/migrations`). Stand-ins (in-memory database, mocked Clerk) are not production verification.

## 1. Tables, writers, readers

| Table | Written by | Read by | Owner isolation |
|---|---|---|---|
| `landing_pages` | owner browser (RLS, Clerk sub); `landing-pages-server.js` `save` (service role, `.eq('clerk_user_id')`) | public: policy "Anyone reads published landing pages" (live window AND not private after `20261227010000`); owner policy | RLS owner policies; `landing_pages_guard` trigger pins owner and `view_count` |
| `landing_page_contacts` | owner (RLS); server `variant` / `revoke` / `restore` | public only through `contact` (allow-listed tokens + approved variant) | RLS `for all` on the sub, insert also needs an owned page |
| `landing_page_events` (coarse totals) | RPC `record_page_event` (anon), lead-capture (service role, kind `lead`) | owner RLS select; RPCs `page_stats`, `page_events_by_contact`, `page_funnel_stats` | owner RLS |
| `landing_page_interactions` | RPC `record_page_interaction` (via server `events`; direct only as fallback) | server `interactions` after `getOwnedPage` | RLS-less table read by the service role only after the owner check |
| `landing_page_heat` | RPC `record_page_heat` (via server `heat`; direct only as fallback) | owner RPCs `page_heat_*` | no grants to anon/authenticated |
| `video_leads` | lead-capture (service role) | owner RLS (select/delete) | RLS on the sub |
| `landing_page_revisions`, `landing_page_private`, `landing_page_form_settings`, `landing_page_library_items`, `landing_page_video_responses` | owner | owner | RLS on the sub, anon revoked where the table holds private data |

Event kinds. Coarse (`landing_page_events.kind`): view, play, progress_25/50/75, complete, cta_click, lead, like, form_start, form_submit, ab_view_a/b, ab_cta_a/b. Detail (`landing_page_interactions.kind`): view, play, progress_*, complete, cta_click, like, watch, seek, cue_shown, cue_click, form_start, scroll_25/50/75/100, booking_click, ab_exposure; the server refuses `lead`, `booking_confirmed`, `purchase_confirmed` from the browser. Constraints: contact id `^[A-Za-z0-9_-]{6,40}$` (events/leads) / `{1,80}` (RPC), session `{6,40}` (heat `{8,40}`), 20 events per batch (heat 40), per-page 1200/min and per-address 120/min through `rate_limit_check`.

Prerequisites: `landing_page_interactions` table (referenced by `20261216090000`, created outside the repo's migration list), `landing_page_is_live` (`20261216090000`), `landing_page_is_private` (`20261227010000`), `rate_limit_check` (`20260730`).

## 2. Findings and fixes (this task)

| Probe | Result |
|---|---|
| B reads/writes A page (save, publish, unpublish, config overwrite, owner reassignment by `clerk_user_id` in the patch) | PASS, 404 and database unchanged (`securityIsolation.test.js`, 13 attacks) |
| B revoke/restore/variant set/clear on A contact, or A contact id on B page | PASS, 404 |
| B reads A visit events; B library list/remove/save under A item id | PASS (A rows and A item untouched) |
| Signed-out owner actions | PASS, 401, no change |
| Personal link visitor sees other prospects, e-mail, notes, owner id, saved profile | PASS: none present; guessed/foreign/malformed contact ids give nothing; revoked link gives nothing |
| Unpublished, scheduled, ended, private page: contact route, events, heat | PASS: nothing stored, nothing returned |
| Forged `lead` through the server events route; malformed/oversized batches; flood | PASS: 400 / dropped / 429 |
| Invented contact id in events | PASS: stored as null |
| **lead-capture accepted a PRIVATE page** | **FIXED** (`index.ts`: 404 when `config.publish.visibility` is `private`) |
| **lead-capture stored any well-formed `contactId`** (phantom prospect) | **FIXED** (kept only when it is a contact of that page; a failed lookup keeps the id) |
| **Heat samples bypassed every server check (browser called `record_page_heat` directly)** | **FIXED**: new server action `heat` (live-page check, known contact, limits); direct RPC only when the server is unreachable |
| **Forgeable lead count** (anon `record_page_event` accepted `lead`) | **FIXED in code**: the browser no longer sends `lead`; lead-capture writes the `lead` event with the service role after the lead is stored (non-duplicate only). Removing `lead` from the anon RPC in the shared database is then safe |
| `recordPageEvent` (browser, anon RPC) ignores private visibility and trusts the contact id | OPEN until the canonical hardening SQL is applied (database-side) |
| Revoked contacts still attribute events through the server route (`knownContactId` checks existence only) | Not changed: attribution only, no content exposed |

Not testable here: real RLS (needs a database), the Netlify edge runtime. Owner reads of pages, drafts, revisions, personal links (list, create, disable, regenerate, export) and leads (list, export, status) go straight from the browser to Supabase under RLS, so their isolation is a policy review (`securityIsolation.test.js` "database wall"), not a route test.

## 3. What breaks if the anon permissions are removed (for the canonical hardening SQL)

| Removed | Remix code that relies on it | What breaks | Safe replacement (done unless noted) |
|---|---|---|---|
| anon `record_page_event` kind `lead` | `src/pages/VideoPage.jsx` `onLead` (was `track('lead')`); `client.js` `PAGE_EVENT_KINDS` | lead total on `page_stats` and the Analytics funnel | lead-capture inserts the `lead` event with the service role; browser no longer sends it. **Redeploy lead-capture and the web app before applying** |
| anon `record_page_event` entirely | `client.js` `recordPageEvent` (view, play, progress, cta, like, form_submit, A/B) | every coarse total and `view_count` | NOT replaced. If the canonical SQL removes it, add a server `event` action (the `heat` action is the pattern). Keep it for non-lead kinds |
| anon `record_page_interaction` | `client.js` `recordPageInteraction` fallback only | nothing while `landing-pages-server` is reachable | none needed (server action `events`) |
| anon `record_page_heat` | `client.js` `recordPageHeat` | heat maps stop | done: server action `heat` first, direct RPC only as fallback |
| anon `page_stats`, `page_events_by_contact` | `client.js` `fetchPageStats` / contacts report, called with the owner's Clerk token | only if the owner's token resolves to role `anon`; `page_funnel_stats` already works with anon revoked, so `authenticated` is the evidence | none; confirm before applying |
| any anon grant on `landing_pages` / `landing_page_contacts` | public page read (`fetchPublicPage`, RLS "Anyone reads published") and `landing_page_contact_tokens` RPC fallback | public pages stop loading | do NOT revoke the select grant; RLS already limits it. The contact table needs no anon grant for visitors (the server reads it) but the owner policies are written `to anon, authenticated` |
| anon `landing_page_availability`, `landing_page_contact_tokens` | `fetchPageAvailability`, `fetchContactPage` fallback | scheduled/ended message and the token fallback | keep |
| anon `rate_limit_check` | none: every caller (`landing-pages-server`, `video-events`, `onboarding-events`, `guest-token`, lead-capture, video-response) uses the service role (asserted in the test) | nothing | revoke from public/anon/authenticated, grant service_role |
| `record_thumbnail_click` (outreach, `published_videos`) | not a Video Pages path | out of scope | note only |

## 4. Deployment order
1. Redeploy lead-capture and the web app (heat via server, no `lead` from the browser).
2. Apply the canonical hardening SQL from OpenHiggsBolt.
3. Verify with the production catalog queries; stand-in results are not that.
