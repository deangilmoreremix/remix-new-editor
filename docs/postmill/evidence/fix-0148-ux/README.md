# Patch 0148 UX fixes: browser and spec evidence

Three small defects found in a real-browser run of the SmartSocial (Postmill) port. All fixes are in patch
`services/postmill/patches/0148-smartvideo-agent-chat-probe-error-toast.patch` plus the shared bridge and the host panel.
Both repos carry the same patch and the same shared bridge files.

## What this is, and what it is not
- Real Chromium (playwright driving google-chrome) against the real patched Postmill frontend (built from vendor/postmill + patches 0001..0148 + brand),
  the real Postmill backend, a throwaway PostgreSQL 16 database and the real host-side code served by Vite.
- Stand-ins (disclosed): a fake SmartVideo host page (no Clerk), an OpenAI stub, a MuAPI mock, a PostgREST stand-in for the Supabase ledger tables.
  The spend ledger, token function and approval clamp run the real code. No live service, no real money, no real keys (all keys are fake test strings).
- The agent rate limit was set to 1 per minute (`SMARTVIDEO_AGENT_RATE_PER_USER_MIN=1`) so the agent's own HTTP 429 answers its runtime probe.
- Before images are from the earlier 0146 browser run (the rig of that run was removed, so there is no second pre-fix build): `before/`.

## Fix 1. Agent chat: failing runtime probe now shows a toast
- Cause: CopilotKit's `/copilot/agent/info` probe refused with 429 raises `runtime_info_fetch_failed`, which was not in `AGENT_RUN_ERROR_CODES`, so no toast.
- Change: code added to the list (`agent.chat.tsx`). CopilotKit words the probe error "status 429" (not "HTTP 429"), so the rate-limit match also accepts that.
  A probe 404 stays silent (as before).
- Wording: the old sentence said "a few seconds"; the agent's window is 60 s (`retryAfterSeconds` up to 60). New English: "You are sending messages too quickly. Wait a minute, then try again."
- Keys touched in the 16 catalogs: `agent_rate_limited_try_again` (reworded; 15 non-English are my machine translations, need native review),
  plus two new keys for Fix 2 below. English is the source.
- Browser (after): `after/F1-probe-2-probe-refused-toast.jpg` (toast ~1 s after the refused probe), `F1-probe-1-message1-run-refused.jpg`, `F1-probe-3-message2.jpg`; log `logs/fix1-agent-rate-limit.log`.
  Before: `before/P1-d-own429-*.jpg` (no toast for the probe case).
- NOT fixed, said plainly: in the probe-failure case the user's bubble still disappears (CopilotKit drops the agent list, "Agent postmill not found", and
  the message cannot be kept without changing the library). With a failing run (not probe) the bubble stays, as before. The toast now tells the person what happened.

## Fix 2. Bulk Create: reason shown when Hybrid and Full are disabled by the daily limit
- Cause: the token function already answers `spendRefused` (daily_cap, monthly_cap, ledger_unavailable) but the host dropped it, so the dialog said
  only "unlock when SmartVideo provides a spend authorization".
- Change: the bridge protocol carries the refusal code (`SPEND_REFUSED_CODES`, validated); `videoModeAvailability` uses `spendRefusedMessage(code)`
  (no amounts); the dialog shows the same sentence under the mode radios (`data-testid=bulk-video-spend-refused`) and as the button title.
  New keys: `designer_bulk_video_spend_daily_cap`, `designer_bulk_video_spend_monthly_cap` (daily: "Daily spend limit reached. Try again tomorrow or contact support.").
- Limits, ledger and approval logic are untouched.
- Browser: `after/F2-daily-cap-reason-next-to-disabled-hybrid-full.jpg` (real ledger holds a 2 USD reservation, host daily cap 3, second approval refused `daily_cap`);
  log `logs/fix2-daily-cap.log`. Before: `before/P2-cap-wall-modes-disabled.jpg` (disabled, no reason).

## Fix 3. Host panel shows what the server approved
- Cause: the panel printed the requested maximum (50 USD / 40 jobs); the server had clamped to 6 jobs / 2 USD.
- Change: `recordServerAnswer` stores the server's answer on the approval; the panel shows "Approved by SmartVideo: up to 6 jobs and $2.00." plus
  "You asked for up to 40 jobs and $50.00; SmartVideo's own limits for one batch applied instead." Before the dialog asks, it says what was requested and that the
  server may approve less. A refusal is shown in the panel too. The request sent to the server and the clamp are unchanged.
- Browser: `after/F3-1-panel-requested-50usd-40jobs.jpg` (before Bulk Create opens), `after/F3-3-panel-and-dialog.jpg` (server answer 6 jobs / 2 USD shown); log `logs/fix3-host-panel.log`.
  Before: `before/P2-full-over-budget-1-panel.jpg` ("Up to 40 jobs and $50.00").

## Verification (exact)
- Stack 0001..0148 on a fresh copy of vendor/postmill: exit 0, zero offset/fuzz/reject (`logs/apply-stack-0001-0148.txt`); hook test 7/7; brand test 13/13.
- Patched Postmill frontend built (prisma generate, nest build, next build: all exit 0) and run in the rig.
- Specs, fail before and pass after (sources swapped back to the pre-0148 version, then restored):
  - frontend (patched tree): agent.chat.spec, agent.chat.real-library.spec, bulk-create-dialog.spend-refused.spec, new-strings-translations.spec: 39 failed / 71 passed before; after the fix, with neighbours
    (agents dir, bulk-create-dialog.spec, smartvideo dir): 26 files, 377 tests pass.
  - host: PostmillBulkBridgeHost.generation.test + bulkGenerationApproval.test: 7 failed / 12 passed before; 19 passed after (both repos). Bridge: 5 failed before (runner, protocol, videoOptions, patch sync); remix 303/303 after.
  - neighbours: remix personalization PostmillBulkBridgeHost* + bulkGenerationApproval* 57/57; host-core 199, muapi 470, host-agent-tools 64 in both repos.
- Not run: ESLint (out of memory here); production `next build` / `vite build` of the two product repos (third-party packages missing here).
- OHB only, already failing before this change: `PostmillBulkBridgeHost.test.tsx` "starts the in-memory bridge" (1 test), and two bridge integration files that need `@remotion/rounded-text-box`.

## Report-only findings (seen in the run, NOT fixed here)
1. An approval reserves its full maximum in the daily ledger and is not released after the batch.
2. A failed provider submit is counted as spent.
3. An in-flight Hybrid asset is lost on reload, and a second paid job can run after a fresh approval.
4. The estimated cost shows only for a 10-row sample in the host panel.
5. Per-row provider job states are not preserved.
