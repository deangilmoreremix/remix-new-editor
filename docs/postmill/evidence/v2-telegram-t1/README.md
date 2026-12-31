# Evidence for slice T1 (Telegram hardening, patch 0020)

All local, in throwaway trees of the patched v2.0.0 copy (patches 0001..0020 + brand). No network, no real token, no real Telegram. A fake Bot API on 127.0.0.1 is used by `specs/fake-server.spec.ts`: these are unit/integration tests, not live verification. Nothing is registered or deployed.

| File | What it is |
|---|---|
| `telegram-package-tests.txt` | verbose vitest listing: Telegram package (8 files, 244 tests) plus `kernel/.../social-delete.adapters.spec.ts` (47): 9 files, 291 passed |
| `nestjs-libraries-related-tests.txt` | wider nestjs-libraries selection: 56 files passed (2 skipped), 1714 passed, 25 skipped |
| `backend-related-tests.txt` | `smartvideo-native-gate.spec.ts` (still `['bluesky']`) and `integrations.controller.telegram-updates.spec.ts`: 25 passed |
| `per-test-comparison-vs-pristine.txt` | per-test comparison against pristine v2.0.0: Telegram package 73 baseline, 68 identical pass, 0 status changes, 5 replaced (reasons in TELEGRAM_SECURITY_REVIEW.md section 10), 176 added; nestjs-libraries (deep3, validation, analytics, smartvideo) 307 of 307 identical |
| `apply-log-tail.txt` | tail of the patch apply log (0 rejects, 0 fuzz, 0 offset; twice, identical trees) |
| `specs/` | copies of the new and changed spec files for review (the source of truth is the patch) |

Mutation checks (one source change at a time, Telegram package re-run, each made tests fail): no-op scrubber 25 failed; `getFileLink` picture 2; no realpath containment 3; no `..` check 2; host from env 1; seam honoured in production 1; platform token allowed 3; `filepath: true` 2; proxy honoured 3; redirects followed 1; 11 media allowed 2; http allowed 3; no SSRF check 8; handshake sends 4; unvalidated reply target 1; raw token as reader key 1.

Not verified: see TELEGRAM_SECURITY_REVIEW.md section 11.
