# Scale-to-zero schedules (carried patch 0005): evidence

Run 2026-12-17 in the sandbox against a scratch copy of the verbatim snapshot with patches 0001 to 0005 applied. No Inngest server, no Beam, no database.

| Check | Command (from the scratch tree) | Result |
|---|---|---|
| The patch applies to a fresh copy and gives the tree it was made from | `services/postmill/apply-patches.sh <copy>`, then `diff -rq` against the edited tree | all six patches apply, trees identical |
| New specs plus the existing media-job poll spec | `vitest run src/inngest/functions/scale-to-zero.spec.ts src/inngest/functions/media-jobs-poll.spec.ts` (apps/backend) | 10 passed (8 new) |
| Job creation requests a sweep, once per minute, and never fails because of it | `vitest run src/database/prisma/ai-settings/ai-settings.sweep.spec.ts` (libraries/nestjs-libraries) | 4 passed |
| No regression in the neighbouring suites | `vitest run src/inngest src/database/prisma/ai-settings` (libraries/nestjs-libraries); `vitest run src/inngest` (apps/backend) | 367 passed; 81 passed. (A first run failed one existing test because my code assumed the repository returns a promise; fixed by awaiting, rerun green.) |
| Type check | `tsc -p tsconfig.json --noEmit` in apps/backend, with and without the patch | 71 errors both times, identical output; none in the touched files (the 71 are upstream's own, e.g. BigInt literals under a lower target) |

What the specs prove: with `SMARTVIDEO_SCALE_TO_ZERO=1`, `comments-collection`, `comms-matrix-sync`, `analytics-collection`, `digest-email-daily`, `digest-email-weekly`, `agent-digest` and `payments-expire-canceled` are not registered; `media-jobs-poll` is triggered by an event, is a singleton, stops when nothing is pending and is bounded at 240 sweeps; no cron fires more than once a day; with the variable unset the full upstream list and the minutely cron come back and patch 0001 still removes the publishing jobs.

What they do not prove: `nest build` of the patched backend, the real Inngest syncing this function list, singleton skipping on a real engine, or that a Beam Pod then actually sleeps. Those need the Beam trial in `docs/postmill/DEPLOYMENT_RUNBOOK.md`.
