# PUB-02 evidence: native Bluesky (app-password login) behind explicit-approval Publish Now

Requirement `PM-PUB-02-bluesky`. Change set: patch `services/postmill/patches/0009-smartvideo-bluesky-native.patch`
(plus the regenerated 0002, the shared host-core/bridge/muapi code and the host files in each repo).

## Status, stated plainly

| Item | Status |
|---|---|
| Live Bluesky authentication (real bsky.social) | NOT live-verified. No authorized Bluesky credential exists in the environment (env var names checked: none contain bsky, bluesky or atproto). No account was created. |
| Live Bluesky publication | NOT live-verified. Nothing was ever sent to bsky.social. Every publish in this folder went to a local TLS STUB (a fake Bluesky service double), never "live". |
| Official Bluesky documentation | Unreachable from the sandbox (WebFetch ENOTFOUND). The claim "app passwords work with two-factor on" is therefore UNVERIFIED, and the "disable two-factor" instruction was removed from the UI rather than replaced by an unverified claim. Limits quoted below come only from the pinned lexicons of `@atproto/api` 0.19.19 (text 300 graphemes, images at most 4 with image/* at most 2,000,000 bytes, video/mp4 at most 100,000,000 bytes). Video length limits and daily quotas are not enforced because they could not be verified. |
| Browser verification | Real headless Chromium against the REAL built Postmill frontend and REAL patched backend on a local rig. Simulated and labelled: the SmartVideo host page (the real remix `PostmillBulkBridgeHost`, approval dialog, runner/verifier and host-core client, with a simulated signed-in id; `/approvals` backed by the real host-core service and Ed25519 signer), authentication (forged JWT cookies), the Bluesky service (STUB), the Clerk/broker SSO. The OpenHiggsBolt host code was NOT run in a browser; it is covered by its vitest files only. |

## What ran

1. `http-run.txt`: HTTP-level run (script `rig/http-run.mjs`) against the real patched backend, a real throwaway Postgres 16, a real Redis, the real BlueskyProvider and real `@atproto/api` going through the hardened fetch, with the Bluesky service replaced by a local TLS STUB: 51 PASS, 0 FAIL. Covers service-URL refusals (evil host 409 with nothing sent; http, look-alike, 169.254.169.254, localhost, port 8443 all 400), connect with handle + app password, the original `/integrations/list`, org isolation, the other host prefix, AG-01 `muapi-youtube` rows stored but hidden and not postable, schedule/now creating only QUEUE items with nothing sent, the approval matrix (none 403 `approval_missing`; malformed 403; wrong person 409 at the host; wrong org 404; tampered hash 403 `approval_content_mismatch`; valid 200 with the release URL and exactly one createRecord; replay 409 `already_published`; edited content 403), validation (301 chars 422 `text_too_long`, 5 images "maximum 4 pictures", `.mov` "only accepts MP4"), disconnect and reconnect, no secrets in the backend log or the double's log, 9 audit rows.
2. `browser-connect.txt`, `browser-publish.txt`: real Chromium (Playwright) against the built frontend. Connect: Add Channel lists only Bluesky; the tooltip text has the app-password link and no disable-2FA instruction; the form has exactly two inputs (handle, masked app password) and no service field; no credential appears in any URL (one-time sessionStorage hand-off); the connected account shows as a channel; the window stays open after connect. Publish: the synced `muapi-youtube` row is absent from the composer picker; the 301-character composer preflight message; "Add to Calendar" stays QUEUE with nothing sent; "Post now" opens the real host approval dialog and nothing publishes while it is open; Cancel shows "Not published" with QUEUE and no createRecord; Approve shows "Published to Bluesky" with exactly one createRecord carrying the approved text, DB `PUBLISHED` plus the release URL; the calendar lists the posts; the app password is absent everywhere.
3. `backend-specs-pub02.txt`: per-file results of the patch-0009 specs in a fresh patched copy (provider 110 tests, nestjs-libraries 337 tests incl. real-DB specs `smartvideo-native-publish.realdb.spec.ts` 8/8 and AG-01 `smartvideo-channels.realdb.spec.ts` 17/17, backend gate and rbac 17 tests). The real-DB spec runs the original `integrationList` through the real tool registry (`LoadToolsService`) against the real upstream Prisma client.
4. `stub-bluesky-double-requests.jsonl`: what the STUB double received (record writes only; no credentials).
5. `screenshots/`: 01 Add Channel lists Bluesky, 02 help tooltip, 03 connect form, 04 filled form with masked password, 05 after connect, 05b connected account in the channel filter, 06 composer picker (Bluesky only), 07 and 07b 301-character refusal, 08 Add to Calendar planning item, 09 real host approval dialog, 10 declined toast, 11 approved toast, 12 calendar after publish.

## Acceptance list

| # | Check | Result |
|---|---|---|
| 1 | Bluesky in the original connection interface | PASS (Chromium, screenshot 01) |
| 2 | handle + app password fields, service field not editable | PASS (Chromium, screenshot 03/04; server-side refusal of any other service in the HTTP run and in `security.spec.ts` 57 tests and `social.adapter.security.spec.ts` 42 tests) |
| 3 | Credentials never exposed | PASS (specs assert absence in logs, thrown errors, tool output; HTTP run greps the backend log and the double; browser asserts absence in URLs and page text). Residual: `@atproto/api` per-channel VPN egress is not applied. |
| 4 | Isolation across orgs and the two host prefixes | PASS (real-DB spec and HTTP run) |
| 5 | Original `integrationList` returns the authorized account and only that org's | PASS (real tool registry on real Postgres) |
| 6 | Bluesky in the original composer picker | PASS (real Chromium, screenshot 06) |
| 7 | text/image/video validation messages | PASS in unit specs and the `/posts/valid` endpoint the composer calls (HTTP run); the text refusal was also driven in the composer UI (screenshot 07b). In-composer image/video validation through the UI was not run. |
| 8 | Publish requires explicit approval (none, expired, wrong hash, wrong org, replayed, wrong provider refused; approved path publishes through the STUB double) | PASS (service spec 33, real-DB spec, HTTP run, Chromium) |
| 9 | Automatic publishing disabled | PASS (`smartvideo-native-gate.spec.ts` 13: no `post-publish-*`, `autopost-process`, `missing-post-finder` registered; schedule/now remain planning items; the new route is the only caller of `BlueskyProvider.post`, enforced by the approved-publish context) |
| 10 | MuAPI publishing unaffected | PASS (remix repo re-run: muapi 19 files/216 tests, host-core 4/44, bridge 12/251, agent-tools 10/240 incl. the AG-01 `channels.test.ts` and `channelsPatch.test.ts`; AG-01 real-DB spec 17/17; a synced `muapi-youtube` row is hidden from the composer picker and refused by the publish route in the real-DB spec and the HTTP run) |

## Rebuilding the rig

Scripts are in `rig/` (no keys or certificates are committed). `fresh.sh` makes a patched copy (vendor + 0001..0009 + brand layer), `seed.cjs` seeds two organisations on a throwaway Postgres, `fake-bsky.mjs` is the TLS STUB (needs a locally generated self-signed certificate for bsky.social, video.bsky.app, cdn.bsky.app and DNS preloaded through `dnsmap.cjs`), `hostsim.mjs` and `host-entry.tsx` run the real remix host bridge, dialog and host-core signing, `start-backend.sh` starts the backend, `ui-connect.cjs` and `ui-publish.cjs` drive Chromium (Playwright from `$(npm root -g)/playwright`). `gen-keys.mjs` generates throwaway approval keys for the rig only. Building the frontend can print a Next.js SecurityFatalError upgrade nudge on the first `next build`; re-running the build succeeds.

## Known limits and residual gaps

- No live verification of authentication or publishing (above).
- `@atproto/api` traffic uses an injected fetch (exact host allow-list, https only, kernel `safeFetch` per redirect hop), which closes the upstream SSRF gap, but per-channel VPN egress is not applied to it.
- An `uncertain` publish (provider call made, result not recorded) is never retried automatically; check the Bluesky account before re-creating the post.
- Background comment/analytics reads use the stored credentials read-only.
- Settings still show inert "Auto Post" and "Webhooks" pages (their workflows are removed); the agent's wording about `now`/`schedule` is corrected in AG-03, not here.
- The frontend suite has one failure that also fails on unmodified upstream files in this sandbox: `designer/export-format.spec.ts` "retries a transient 504 once and returns the PDF blob".
