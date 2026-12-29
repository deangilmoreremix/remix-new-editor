# Video Pages release checklist (Task 08)

Both repositories share ONE Supabase project (`bzxohkrxcwodllketcpz`), one Beam Scrapling worker and the same event contract. Nothing below has been done by the coding session unless it says so: no merge, no migration, no deploy.

## Status by stage

| Stage | OpenHiggsBolt (go.smartvid.app) | remix-new-editor (smartvid.app) |
|---|---|---|
| Implemented | Tasks 01-08 on `claude/sleepy-carson-v83qg0` | ported on the same-named branch |
| Locally verified | vitest + `next build` pass; browser specs on stand-in services | vitest + lint + `vite build` pass; browser specs on stand-in services |
| Merged | PR #535 open (clean, `main` already merged into the branch) | PR #683 open (clean, `develop` already merged into the branch) |
| Deployed | no | no |
| Production verified | no (discovery fails `BACKGROUND_WORKER_500` on prod) | no (browser discovery off: `ENABLE_BROWSER_DISCOVERY` not true) |

## 1. Merge order

1. Merge OpenHiggsBolt PR #535 into `main`, then the remix PR #683 into `develop`. They are independent builds; the database is shared, so do step 2 between the deploys if you can.
2. Netlify builds both automatically on merge.

## 2. Supabase (apply to project `bzxohkrxcwodllketcpz`, once, in this order)

Already applied in production (checked read-only): `personalization_business_profiles`, `landing_page_interactions`, `landing_page_library`, `landing_pages_private_visibility`, `landing_page_slugs_reserved_names`, the private-profile, revision, schedule/expiry and reply-review migrations. Leads already have `submission_id` and `attribution`.

Pending (none applied):

1. `supabase/migrations/20261228020000_reserve_licenses_vendor_slugs.sql` (OpenHiggsBolt): reserves the new `licenses` and `vendor` routes as link names. Check first: `select id, slug from public.landing_pages where lower(slug) in ('licenses','vendor');`
2. remix `supabase/migrations/20261228000000_landing_page_interactions.sql`: idempotent `create table if not exists`; a no-op on production (the table exists).
3. `docs/video-pages/pending-migrations/20261228010000_landing_page_hardening.sql` (security hardening; NOT in `supabase/migrations/` on purpose). Read its README. **Deploy the remix `lead-capture` function and the remix web app BEFORE applying it**, or remix lead counts stop. Production today (read-only check): `record_page_event` is executable by `anon` and accepts the `lead` kind, `page_stats` and `page_events_by_contact` are anon-executable for any page id, and none of the record functions check private visibility. The hardening SQL fixes these. Confirm first that the remix owner dashboard's token is not role `anon` (the funnel function already works with anon revoked, which suggests it is not). Section 4 of the SQL (grants) is the riskiest; comment it out first if an owner panel stops loading.

## 3. Redeploys

- Supabase edge function `lead-capture` (remix source `supabase/functions/lead-capture`): private-page refusal, contact-id check, server-written `lead` event. Without it, remix leads have no lead event and the funnel undercounts.
- Netlify function `landing-pages-server` (ships with the remix merge): owner action, heat action, regenerate link.

## 4. Beam Scrapling worker (do not rebuild; it is a redeploy)

- Deployment: `smartvideo-personalization-discovery` (Beam Pod, `services/scrapling-worker/beam_app.py`). Repo source is `WORKER_VERSION 2026.12.28` and identical in both repos.
- The repo docs say the live worker is an older, unverified build; this session could not read Beam (401). Check what is live: `GET <pod-url>/health` (reports `version`, `build_sha`), or `node scripts/verify-beam-worker.mjs --expect-sha <sha>`.
- If older than 2026.12.28: `bash services/scrapling-worker/stamp_build.sh` then `beam deploy services/scrapling-worker/beam_app.py:pod --name smartvideo-personalization-discovery` from the repo root. Both apps work without it; the new lists (videos, offers, contacts, locations, testimonials) are simply empty until then.
- Netlify env, both sites: `BEAM_DISCOVERY_URL`, `BEAM_DISCOVERY_SECRET` (equal to the pod secret `BEAM_DISCOVERY_SECRET`). smartvid.app also needs `ENABLE_BROWSER_DISCOVERY=true` for browser-rendered discovery.

## 5. Production blockers (owner only)

- go.smartvid.app discovery returns `BACKGROUND_WORKER_500`. Read-only Netlify look (site `marvelous-strudel-a6dc23`, last 3 days): `personalization-browser-discovery` answered 500 in 50-150 ms with a 628-byte text/plain body and NO retained log lines, called from the Netlify-side `/api/personalization/project` function; a function that fails that fast with a plain-text body usually fails at start-up or its first guard (missing or wrong environment value such as `ENABLE_BROWSER_DISCOVERY`, `BEAM_DISCOVERY_URL`/`BEAM_DISCOVERY_SECRET`, `INTERNAL_FUNCTION_SECRET`, `SUPABASE_SERVICE_ROLE_KEY`, or a bundling error). The response body and function logs are not readable from here; open the failing request (id `01MAY5HXF15A1V9NEVZJ2EVQ5H`) in the Netlify dashboard function log to see the exact message.
- smartvid.app discovery falls back to static extraction until `ENABLE_BROWSER_DISCOVERY` is set.
- Real YouTube, Vimeo and Wistia playback milestones were tested with fakes only; check one real embed of each after release.
- Signed-in production QA has not been repeated since these changes.

## 6. Known, not fixed

- Remix `discoveryBeamPoll.ts` drops the worker's `usage` and `blocked_reason` (the "site blocks automated access" reason is not shown).
- Checked read-only against production: `page_stats` and `page_events_by_contact` are plain (security-invoker) SQL functions and `landing_page_events` has one SELECT policy, "Owners read their page events" (page owner by JWT `sub`), so a signed-in stranger or anon caller gets zero rows for someone else's page. Not a leak; revoking anon execute in the hardening SQL is hygiene only.
- Muted autoplay used to count as a play; a follow-up change counts a play only after the visitor interacts (see the Task 08 gaps section of the parity doc).
- Past view counts stay with the old id when a personal link is regenerated.
- Remix develop's own `package-lock.json` is out of step with its `package.json` (`npm ci` fails); `npm install` works. Not changed here.
- Remix `demoSections.test.js` ("every tour reachable", 59 vs 60) fails on the `develop` code that is unchanged by this branch.
