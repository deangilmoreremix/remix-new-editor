# Scrapling worker contract and compatibility (Task 08)

Scope: which worker is deployed versus the repository source, whether both repositories read the old and the new response safely, and what the owner must do. Nothing here was deployed, run or called: the worker endpoint was never called, no Beam command was run.

## 1. Deployed versus repository

| Question | Answer | Evidence |
|---|---|---|
| Deployment name | `smartvideo-personalization-discovery` (a Beam Pod) | `services/scrapling-worker/beam_app.py` (`Pod(name=...)`), `docs/personalization/SCRAPLING_BEAM_DEPLOYMENT.md` |
| Repository source (OHB) | `WORKER_VERSION = "2026.12.28"`, last commit `fa47308c` (2026-12-27). 41 features reported by `/health`. | `services/scrapling-worker/app.py`, `git log -- services/scrapling-worker` |
| Repository source (remix) | Byte-identical to OHB: `diff -rq services/scrapling-worker` between the two checkouts printed nothing (same `WORKER_VERSION`, same files). The VO-05 merge of `published_facts.py` closed the earlier 72 vs 71 file divergence. | file comparison on 2026-12-28 |
| Which commit is deployed | **Not known.** `config/beam-services.json` lists the service as `UNKNOWN` (no version, no deployment id); `docs/BEAM_SERVICE_INVENTORY.md` says "NO EVIDENCE"; `docs/personalization/SCRAPLING_BEAM_DEPLOYMENT.md` says "Not deployed: the live worker is still the old build". The worker reports its own commit at `GET /health` (`version`, `build_sha`, `features[]`) but that is the worker endpoint, which is metered and was not called. |
| Beam API read | Attempted plain GET requests to `api.beam.cloud` for the deployment list: `/api/v1/*` returned 404 and `/v2/deployment/` returned 401 "Authentication credentials were not provided" (no credential was injected in this session). Nothing was learned from Beam. |
| Does the deployed worker have videos / offers / contacts / testimonials / locations? | **Unknown, probably not.** The worker gained `video_items`, `contact_points`, `Offer` detail, locations and testimonial detail in commits `3e7143c9`, `f852263b`, `058db305`, `a256067b` (2026-12-16/17), and Phase 26 facts (ratings, events, team, headlines, industry hints, unanswered questions) in `41b544ec` (2026-12-13). The README and `vo-05-worker-reconciliation.md` mark all of it "REQUIRES REDEPLOY" and the last recorded deploy plan expects `/health` version `2026.12.21` or older. The only worker keys that older builds already sent are the original `products`, `services`, `testimonials` (basic), `ctas`, `faqs`, `brand`, `opening_hours`, contacts as `phone` / `email`. |
| Redeploy needed? | **Yes** for the facts to appear, unless the owner confirms `/health` already reports `version: "2026.12.28"` and `build_sha` `fa47308c...` or newer. The apps work either way (section 3); without the redeploy the new lists are simply empty. |

### Owner actions (none were run here)

1. Check what is live: `curl https://<pod-url>/health` (open, no token). Compare `version` with `2026.12.28` and `features[]` with `WORKER_FEATURES` in `app.py`. Or `node scripts/verify-beam-worker.mjs --expect-sha <sha>` (existing script).
2. If older: from the repo root, `bash services/scrapling-worker/stamp_build.sh` then `beam deploy services/scrapling-worker/beam_app.py:pod --name smartvideo-personalization-discovery` (add `BEAM_WITH_CHECKPOINTS=1` only if the two Supabase secrets exist in Beam and `20261210000000_scrapling_crawl_checkpoints.sql` is applied). Not run.
3. Settings on the pod, all optional: `BEAM_DISCOVERY_SECRET` (secret, must equal the Netlify value; the only required one), `SCRAPLING_RENDER_JS`, `SCRAPLING_MAX_CONCURRENT_JOBS` (3), `SCRAPLING_MAX_JOB_SECONDS` (300), `SCRAPLING_RESULT_CACHE_TTL_SECONDS` (21600), `SCRAPLING_MAX_BROWSERS` (1). Netlify (both sites): `BEAM_DISCOVERY_URL`, `BEAM_DISCOVERY_SECRET`.
4. Cost note: `keep_warm_seconds=10`, scales to zero, one container, no GPU. No setting here was changed.

## 2. Periodic jobs, keep-alives and polling

Searched both repositories for `setInterval`, `schedule:`, `cron`, `netlify.toml` schedules and `health` calls near discovery.

- Scheduled Netlify functions (both repos): `scheduled-publish` (every minute), `domain-alert-sweep` and `push-quiet-flush` (every 15 minutes), `digest-daily` (daily). None references discovery, Scrapling or Beam (`digest-daily` and `push-quiet-flush` only matched the word "discover" in unrelated text; neither calls the worker).
- No keep-alive, warm-up or `/health` ping exists in either repository. `discoveryBeamClient.ts` has no health call.
- Browser polling, all user-started and bounded: `useBusinessDiscovery.ts` polls the app's own status route every 2 s up to 150 times and stops on completion, cancel or leaving; `BulkDiscoveryPanel.tsx` polls the app's own campaign route (not the worker) only while a campaign the owner started is active; `useBulkApprovals.ts` syncs approvals with Supabase (not the worker) every few seconds while the panel is open.
- Result: **no periodic job or polling loop wakes the worker.** Nothing was added.

## 3. Field-by-field contract

"Old" = a worker that predates Task 03 (no `videos` / `video_items` / `offers` detail / `contact_points` / locations / testimonial detail). "New" = `2026.12.28`. Both consumers are the same code; the remix path differs in the file locations listed.

| Worker field (`business_profile`) | Old shape | New shape | OHB consumer | Remix consumer | Safety rule (enforced in) |
|---|---|---|---|---|---|
| `videos` | absent | `string[]` of addresses (legacy) | `adaptWorkerProfile` then `normalizeDiscovery` (`videoItem`) | same files under `src/lib/landingPages/enhance/` | https only, no credentials, must classify as an allowlisted embed (YouTube, Vimeo, Wistia) or a video file; else dropped (`classifyVideoUrl`, `embedProviders.js`) |
| `video_items` | absent | `{url, kind, provider, title, thumbnail_url, source_url, method, confidence}[]` | same; wins over `videos` | same | same, plus thumbnail and source page pass `httpsUrl`; capped at 24; unapproved and rights `unreviewed` until the owner decides |
| `offers` | absent or `{text, valid_until}` | adds title, discount, code, price, `valid_from`, image, url, ... | `offerItem`; page-side `createFrom.offerLive` | same | link needs owner approval (`linkApproved:false`); expired offers (`endsAt` before today) are not offered for a page (`listSourceItems`); capped at 12 |
| `contact_points` | absent | `{kind, value, label, location_id, ...}[]` | `contactItem` (`phone` libphonenumber, `email` validated) | same | contact page / form values must be https; capped at 24; unapproved |
| `testimonials` | `{text, author}` | adds role, company, rating, source, platform | `cleanTestimonial` | same | capped at 12; unapproved; third-party attribution kept |
| `locations` | absent | `dict[]` with address parts, hours, map and page urls | `cleanLocation`, `dedupeLocations` | same | map / page urls through `httpsUrl`; capped at 20 |
| `ctas` | `{url, text, intent}` | adds `method`, `detail` | `adaptWorkerProfile` then CTA rows | same | https only; unapproved |
| `products`, `services` | base fields | adds images, features, benefits, video_urls, purchase_url, booking_url | catalog entity code | same | `image`, `url`, `buyUrl`, `bookingUrl` all through `httpsUrl` |
| `brand` | colours, fonts | adds logo_variants, background and secondary colour, tagline | `adaptWorkerProfile`, `brandKits` | same | colours through `hex`; logo via asset pipeline |
| `social_profiles` | `{platform: url}` | same | `normalizeDiscovery` (https only); `beamProfileContent.ts` for the client form | same files | https only, no credentials |
| `ratings`, `events`, `team_members`, `headlines`, `industry_hints`, `unanswered_questions` | absent | rows with `source_url`, `method`, `confidence` | `adaptWorkerProfile` | same | value-range checks; team keeps name and role only; none reach a page unapproved |
| unknown extra keys, null values | n/a | n/a | ignored | ignored | `normalizeBeamResult` passes the profile through whole, readers pick known keys only |
| `discovered_assets[]` | same | same | `normalizeBeamAsset` (`discoveryBeamPoll.ts`) | `netlify/functions/_personalization/src/server/discoveryBeamPoll.ts` | `preview_url` must start with http(s); the profile layer then keeps https only |
| `usage`, `blocked_reason` (top level) | absent | present | `normalizeBeamUsage`, `blockedReason` | **not read** (older copy of `discoveryBeamPoll.ts`, harmless: the keys are dropped) | numbers only |

Tests: `src/lib/landingPages/__tests__/scrapling08Contract.test.js` (old shape, new shape, partial, null and garbage in every field, 500-row arrays, hostile addresses, embed allowlist, offer expiry) and `src/shared/personalization/__tests__/scrapling08Contract.test.ts`. Existing fixtures reused: `beamWorkerComplete.json`, `workerNewShape.json`.

## 4. OHB defects found and fixed (this task)

| # | Where | Failing input | Fix |
|---|---|---|---|
| O1 | `src/lib/landingPages/enhance/businessProfile.js` `httpsUrl` | `https://user:pw@evil.example/a` was accepted as a CTA address (credentials in a link a customer might publish) and `https://127.0.0.1/..`, `https://localhost/..`, `https://192.168.x.x/..`, `https://[::1]/..`, `https://*.internal` were accepted for videos, images and links | reject an authority containing `@` and loopback, private-range, link-local, metadata and internal host names (`PRIVATE_FETCH_HOST`). Applies to every field that goes through `httpsUrl`. |
| O2 | `src/shared/personalization/beamProfileContent.ts` `businessContentFromBeamProfile` | `{products: {}}` or `{services: 'x'}` threw `TypeError: (profile.products ?? []) is not iterable`; a profile with `social_profiles: 'x'` was read as an object | `asList()` guard and an object check on `social_profiles` |
| O3 | same file, `isHttp` | `http://...`, and `https://user:pw@host` were accepted as social links and as the CTA test in `clientPatchForFact` | https only, no credentials |

## 5. Remix defects to port (remix owner agents; not edited here)

The remix files are the same code as OHB before this task (`businessProfile.js` differs by one `let`/`const` lint change; `workerProfile.js`, `factUtils.js`, `createFrom.js`, `savedProfile.js` are identical; `beamProfileContent.ts` has the same lines). Each defect reproduces with the new tests copied unchanged.

| # | File (remix) | Function | Failing input | Minimal fix |
|---|---|---|---|---|
| R1 | `src/lib/landingPages/enhance/businessProfile.js` line 27 | `httpsUrl` | `https://user:pw@evil.example/x`, `https://127.0.0.1/x`, `https://localhost/x`, `https://10.0.0.5/x`, `https://[::1]/x`, `https://host.internal/x` in `ctas[].url`, `video_items[].url`, `products[].image_url`, `offers[].url`, `contact_points[].value` | replace the one-line arrow with the multi-line version in OHB `businessProfile.js` (rejects `@` in the authority and `PRIVATE_FETCH_HOST` hosts) |
| R2 | `src/features/personalization/shared/personalization/beamProfileContent.ts` line 128 | `businessContentFromBeamProfile` | `{products: {}}`, `{services: 'x'}`, `{social_profiles: 'x'}` (TypeError, form never fills) | copy the `asList` helper and the `social_profiles` object guard |
| R3 | same file line 108 | `isHttp` | `http://insta.example/a`, `https://user:pw@tiktok.example/a` accepted | `/^https:\/\/[^\s"'<>\\]+$/i.test(v) && !v.slice(8).split(/[/?#]/)[0].includes('@')` |
| R4 | `netlify/functions/_personalization/src/server/discoveryBeamPoll.ts` | `normalizeBeamResult` | none crashes; `usage` and `blocked_reason` from a new worker are dropped, so the new "site blocks automated access" reason is not shown | copy `normalizeBeamUsage` and the two result keys from OHB (also copy the matching `BeamJobUsage` type in `discoveryBeamClient.ts`) |
| R5 | `src/lib/landingPages/enhance/embedProviders.js` | n/a | differs from OHB only by an eslint-disable header line | none |

Port steps: copy the two test files (they use relative imports; the `.ts` one imports `@/server/discoveryBeamPoll` so change that to the remix path), apply R1 to R4, run vitest for `src/lib/landingPages` and the personalization folder.
