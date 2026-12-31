# Slice T2: Telegram enabled behind the approval gate (patch 0021) - evidence

Identical in both repos. Review and decisions: [../../TELEGRAM_SECURITY_REVIEW.md](../../TELEGRAM_SECURITY_REVIEW.md) sections 12 and 13. Coverage status: [../../PLATFORM_COVERAGE.md](../../PLATFORM_COVERAGE.md) (Telegram: **Implemented but unverified**).

**Everything here ran against a LOCAL FAKE Telegram Bot API on 127.0.0.1.** "Sent" always means "received by the fake". The fake proves our code paths (gate, approval, one message, token handling); it does not prove anything about the real Telegram. No real bot token, Clerk, MuAPI, Bluesky, LLM or production/network database was used. All tokens are the obviously fake `123456789:AAFAKE...`.

## Contents

- `results/live-drive.txt` - 67 checks against the BUILT backend (`node dist/.../main.js`, real HTTP, forged session JWTs, host-signed approvals with a throwaway Ed25519 key): 67/67 passed.
- `results/browser.txt`, `results/browser-visible-publish-calls.json`, `screenshots/` - the Chromium run (system Chrome, device scale factor 1, outbound blocked, forged fixture session) against the built frontend and the live backend.
- `results/locales.txt`, `screenshots/L-*` - Add Channel and the Telegram connect dialog in `en`, `de`, `ar` (rtl) and `ja`.
- `results/per-test-comparison.txt|json` - per-test comparison of the tree with patches 0001-0020 against 0001-0021 (five vitest roots).
- `parity/` - feature-parity introspection (routes, providers, Inngest functions, agent tools) of the booted patched backend: `diff-t2-vs-oldpatched.json` (against the patched tree before 0021), `diff-t2-vs-upstream.json` (against pristine v2.0.0), `introspect-t2-patched-unset.json.gz`.
- `specs/` - copies of the main new spec files and the fake Bot API test kit (the files live in patch 0021 and in the patched tree).
- `scripts/` - the rig: fake Bot API (`fake.mjs`), rig-only seam preload (`preload.cjs`), live drive (`drive.cjs`), Chromium scripts (`browser.cjs`, `locales.cjs`), seed, start/reset/up, host simulator (`host/`), `compare-per-test.py`, `env.sh.redacted`. Paths point at the scratch trees; keys and JWTs are generated per run and are not kept.

## Results

Fresh application of the full patch set plus brand script to two fresh copies of pristine v2.0.0: zero rejects, fuzz or offsets, the two trees identical (and equal to the tree that was built, apart from two tooltip brand words in a copied file of the rig tree). `node --test` (db, brand, hook, deploy, broker) 88/88 including the real fresh-apply test.

| Suite | Result |
|---|---|
| libraries/providers/telegram | 264 passed (244 before) |
| libraries/providers/kernel | 2380 passed (2380 before) |
| libraries/nestjs-libraries | 13701 passed, 39 skipped (13639 before) |
| apps/backend | 2753 passed, 1 failed (2742 before, same 1 failure: `template-store.controller.spec`, ENOENT path, also fails in the 0001-0019 tree) |
| apps/frontend (unbranded comparison tree) | 9042 passed, 32 failed after the web3-init fix; the same 32 fail before; they are brand-text tests, and their 19 files pass 418/418 in the branded tree |
| services/postmill host-core / muapi / bridge | 59 / 224 / 251 passed |

Per-test comparison: no test that passed before fails now. Names that disappeared are listed with the reason (allow-listed intended changes: native list now two providers, Telegram remote delete refused, comms refused, env token path removed, one connect-word/other-org case; plus tests whose name contains a timestamp or a path) in `results/per-test-comparison.txt`. One real find: `web3-init.spec` failed in the first full run (the Telegram tile now needs a saved bot); the spec was updated and passes.

Live drive of the built backend (every owner-decision case):
- (a) publish refused without approval, malformed, wrong hash, wrong org, other person, expired, other provider, other post, forged signature (403), tampered text, media (403/422) and chat id (403 `approval_content_mismatch`); replay 409; nothing reached the fake in any refused case.
- (b) valid approval: exactly one `sendMessage` with the approved text to the stored chat.
- (c) reply: refused without approval, with other text, other org; valid: exactly one `sendMessage` with `reply_to_message_id`; ordinary reply and add-comment routes 403 `native_reply_needs_approval`; like 400.
- (d) remote delete 409 `REMOTE_DELETE_UNSUPPORTED`, no `deleteMessage`, row kept; capabilities `canDelete:false`.
- (e) now, future and past scheduled rows are planning only: nothing sent after 6 s.
- (f) second organization saving the same bot token: 400 `telegram_bot_in_use_by_another_workspace`; a different token accepted.
- (g) no bot token in any response, `integrations/list`, `channels/sync` or the server log; the stored token is encrypted.
- (h) the other organization cannot read the connect updates, the channel list or the approval (404/410).
- Redis down: the request was **not served as a publish** (nothing sent), but the live backend held it 25 s in the throttler and never answered 503; the clean 503 is only proven at service level (see Not verified).
- The fake saw only `getMe`, `getUpdates`, `getChat`, `sendMessage`: no webhook, no direct message (comms off).

Chromium (see `browser.txt`, 26/26 checks; the app tried to load `js.stripe.com`, which the rig aborted, so nothing left the machine): Add Channel lists Telegram next to Bluesky and no MuAPI platform; with no bot saved the tile opens Settings -> Channels (a generic "Failed to connect" toast was the defect found in the first browser run and fixed in 0021); the bot-token form shows the masked Bot Token field, the "Telegram BotFather" link and the four setup steps; the guided connect shows the server word (16 characters), the fake receives `/connect <word>`, the channel appears and nothing is sent; the composer offers the Telegram channel; the planning labels (Plan / Plan for now / Add to calendar) are unchanged; Add to calendar creates a QUEUE row and sends nothing; the "Plan for now" action opens the host approval dialog ("Publish now to Telegram?", text, channel, fingerprint); Cancel shows "Not published" and sends nothing; approving shows "Published to Telegram" and the fake received exactly one `sendMessage`; the row is PUBLISHED with a `t.me` link; the calendar shows all three items. Add Channel and the connect dialog render translated in `de`, `ar` (rtl) and `ja`.

Feature parity (booted patched backend vs the previous patched tree): +3 routes (`GET /integrations/telegram/connect-word`, `POST /smartvideo/publish/reply/preview`, `POST /smartvideo/publish/reply/now`), +1 provider (`social/telegram@v1`; the registry has exactly two social providers, `social/bluesky@v1` and `social/telegram@v1`), 0 Inngest function changes (29 = 29, no triggers changed), agent tool set identical (37 tools; the only difference is the `integrationSchema` description "platform identifier (bluesky, telegram)"), MCP exposure and the outward-tool guards equal. Against pristine v2.0.0 the only extra routes are the six smartvideo/Telegram ones and 43 social providers stay unregistered (it was 44 before Telegram).

## Not verified

- **The real Telegram.** Never contacted. Publishing, reply, admin check, caption/file limits, `getUpdates` and the `node-telegram-bot-api` behaviour against `api.telegram.org` are proven only against the fake.
- The live-boot path used a rig-only preload (`scripts/preload.cjs`, not part of any patch) that sets `NODE_ENV=test` for the single bot construction so the production-forbidden test seam can point the built backend at 127.0.0.1. The production refusal of the seam is a unit test, not re-run on the built backend.
- Redis down on the built backend: not served as a publish, but not observed as a 503 (held by the throttler, 25 s). 503 `redis_unavailable` is a service-level result.
- Two organizations saving the same bot token at the same instant (no unique DB constraint on the encrypted value): residual race, documented in the review.
- No server-side abort of the connect poll when the dialog closes; it is bounded by the word's 600 s expiry and the poll limits.
- Agent and MCP tool calls were not run with a model; "no agent tool publishes" rests on the tool registry (identical to before), the reply guard specs and the live comment routes.
- The seven new i18n keys were sampled in `de`, `ar`, `ja` only; translations are machine-quality. `ar` rendering was seen in the dialog title and body, not every key.
- The host approval dialog in the browser run is a SIMULATED host page (the real `host-core` model and signer with a throwaway key); the real SmartVideo/GoToSocial host pages were not run.
- Deployment, Beam, Netlify, Supabase: not touched.

## Owner steps for a live Telegram test (needs the owner's bot and chat; a short approved test message)

1. In Telegram, talk to @BotFather, `/newbot`, copy the API token (keep it secret; never paste it in chat or a ticket).
2. In SmartSocial open Settings -> Channels -> Add Channel -> Telegram, name the bot, paste the token, enable, Save.
3. Add the bot as an administrator to your test channel or group (post permission).
4. Add Channel -> Telegram -> Connect Telegram, then post `/connect <word>` (the word shown in the dialog) in that channel within 10 minutes. The channel appears; nothing is sent.
5. Compose a short, owner-approved test text, choose the Telegram channel, use "Plan for now", read the approval dialog (where, text, fingerprint) and approve. One message must arrive; check the `t.me` link on the post.
6. Do not schedule, repeat or bulk anything; remote delete is disabled (delete the message in Telegram, then remove the post in SmartSocial).
