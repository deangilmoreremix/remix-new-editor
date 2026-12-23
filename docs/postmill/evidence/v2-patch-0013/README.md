# Evidence: patches 0013 / 0014 / 0015 and migration 0004 (fixes U1, U2, U3 of the v2.0.0 UI parity run)

Everything here was produced on a local machine: scratch Postgres 16.15 (pgvector 0.6.0), local Redis, Chromium (Playwright, deviceScaleFactor 1, headless, outbound network blocked), no LLM, no real Clerk/MuAPI/Bluesky,
**no production or network database, no Supabase call**. Migration 0004 is **prepared and rehearsed, NOT applied**. Nothing is deployed.

| Defect | Fix | Where to look |
|---|---|---|
| U1 `/copilot/list` 500, agent thread list empty | patch `0013` + migration `0004` (+ `SMARTVIDEO_MASTRA_SCHEMA=postmill`) | `db-0004/`, `runtime/`, `browser/patched2-agents-*.webp` |
| U2 "Share with client" visible with the share switch off | patch `0014` | `browser/data-switch-off.json`, `data-switch-on.json`, `patched2-posts-*`, `patched2-share-modal-*`, `patched2-public-*` |
| U3 composer Repeat label spilled out of its 42 px box | patch `0015` | `browser/repeat-summary.json`, `patched2-composer-*` vs `upstream-composer-*` |

## U1: what was driven

- `db-0004/REVIEW_PACKAGE.md`: what 0004 creates (38 tables, 6 columns, 38 constraints, 58 indexes; no function, trigger, enum, sequence, grant, drop), how it was derived from the library's own `init()`, privilege model, apply order and owner steps.
- `db-0004/rehearsal-0004.txt`: `services/postmill/db/test/rehearse-0004.sh`, 22 checks, all passed (apply, catalog equal to init() except the two unused observability objects, re-run fails safely, runtime has DML only and 8 DDL attempts refused, rollback exact, rollback refuses with data).
- `db-0004/apply-script-scratch-run.txt`: the real `apply-mastra-tables.sh` (guard, URL check, pre-flight, hash-approved apply) against the scratch database (passwords masked).
- `runtime/runtime-ddl-check.txt` (summary) and the logs it was computed from: Postgres `log_statement=ddl`, every statement the `postmill_runtime` role sent.
  A (switch unset): 23 refused `CREATE TABLE IF NOT EXISTS "public"."mastra_*"`, `/copilot/list` 500. D (switch on, 0004 applied): 0 DDL, 0 errors, `/copilot/list` 200.
- `runtime/thread-cycle-after-0004.txt`: createThread, listThreads, getThreadById, saveMessages, recall, updateThread, deleteThread and get-after-delete through the real `@mastra/memory` Memory on the real store, as `postmill_runtime`. `runtime/copilot-endpoints-after-0004.txt`: the HTTP endpoints.
- Chromium: `/agents` lists the thread (`patched2-agents-off.webp`; `copilotListStatuses: [200]`). The upstream bug was an empty list.

## U2: what was driven (two builds of the same patched tree state: flag off, flag on)

| | switch off (unset) | switch on (`SMARTVIDEO_CALENDAR_SHARE=1`, backend and frontend) |
|---|---|---|
| `/posts` "Share with client" buttons | 0, no `/calendar-share` request | 1 |
| modal | not reachable | link form with Client link, Expiry date, Save settings (PUT 200), Disable link, Copy link; same as upstream |
| `/share/calendar/<valid token>` | not driven (backend 404 by 0010) | 200, "View-only calendar" renders |
| `/share/calendar/<bogus>` | "This calendar is unavailable or has expired.", no Retry, no request, no page error | same text, Retry present (404 from backend), no page error (upstream behaviour) |

Observation (not a patch defect, **new finding U5**, present on pristine upstream v2.0.0 too, measured with `scripts/modal-probe.cjs`): when an organization has **no** share row yet, `GET /calendar-share` answers 200 with an empty body and the modal shows
"Client sharing is unavailable for your plan or role." on upstream and on patched alike, so the first link cannot be created from that dialog. The run with the flag on used a fixture row (like upstream's own parity fixture). Not changed here: with the switch on, behaviour is upstream's by requirement.

## U3: measured, Chromium 158, composer bottom bar (`browser/repeat-summary.json`, screenshots)

| Width | upstream Repeat label | patched label | lines up / patched | text overflow of its own box (up / patched) | other items overflowing in the row (up / patched) |
|---|---|---|---|---|---|
| 1440 | `Repeat: Never` | `Repeat: Never` | 2 / 2 | 0 px / 0 px (button 146x42 both) | "Color on the calendar" 3 lines, 10.9 px (both, upstream's own label) |
| 1536 | same | same | 2 / 2 | 0 / 0 (146x42 both) | up: "Color on the calendar" 10.9 px; patched: none |
| 1600 | same | same | 2 / 2 | 0 / 0 (159x42 up, 164x42 patched) | none / none |
| 390 | same | same | 1 / 1 | 0 / 0 (169x34 both) | none / none |

The patched button keeps `aria-label` and `title` = "Repeat: Never (planning only)". Before 0015 the label read "Repeat (planning only): Never" and took 3 lines at 1440. Note the pre-existing upstream crowding at 1440: the Repeat button and the neighbouring
"Plan for now" / "Post now" button overlap on screen on both builds (see the screenshots); this is upstream's layout, not changed.

## Tests (all on the patched, branded tree `v2parity/patched2`, Node 24)

- `libraries/nestjs-libraries` (`src/chat`, `i18n-guard`, `languages.sync`): 70 files, 660 tests, passed (includes the new `mastra.store.config.spec.ts`, 4 tests).
- `apps/frontend` (`src/components/launches`, `src/components/composer`, `src/app`): 192 files, 1654 tests, passed (new `calendar-share-switch.spec.tsx` 5 tests, `repeat-label-fit.spec.ts`, updated `repeat.component.spec.tsx`).
- `apps/backend` (calendar-share and public-api specs): 18 files, 400 tests passed. `libraries/helpers`: 26 files, 483 passed. `src/database/prisma/ai-rag`: 2 files, 46 passed.
- Node: `node --test services/postmill/db/test/*.test.mjs services/postmill/{brand,hook,deploy,broker}/test/*.test.mjs` (see "Node suite" in the report of the run; final numbers in `V2_MOVE_STATUS.md`). Guard tests: 25 earlier plus 3 new, all passing.
- Upstream's own `repeat.component.spec.tsx` run against the patched component: 7 of 9 fail, 2 pass (`tests/upstream-repeat-spec-on-patched.txt`). They look the trigger up by the exact accessible name `Repeat: Never` / `Repeat: Week`; the planning-only
  `aria-label` is a deliberate difference (also true since 0011), so the carried spec was updated to the new names. The visible text equals upstream's.

## Not verified

- **Migration 0004 is not applied anywhere except local scratch databases.** Not run on Postgres 17, the Supabase pooler or non-empty data. The owner must approve and apply it (steps in `db-0004/REVIEW_PACKAGE.md`). Until then production keeps `/copilot/list` failing if the backend runs with the switch on (it then fails on a missing table instead of on permissions) and if it runs with the switch off (permission denied).
- Live agent runs with an LLM (tool calls, working memory writes by a model, semantic recall with embeddings, `observational_memory` use in a real conversation) were not run; only the storage calls that the thread endpoints and Memory make were driven, and the chat page itself rendered "AI is not configured".
- Mastra observability (`mastra_ai_spans` trigger) is intentionally absent; if enabled later it needs its own migration.
- The forged fixture session (a signed cookie plus CSRF cookie for a fixture user) replaced the real sign-in; real Clerk/SSO was not re-run for these three patches.
- Firefox, WebKit, iOS and light mode were not re-driven; widths 1440/1536/1600/390 in dark mode only. The row-crowding of upstream at 1440 is unchanged.
- Production build/deploy on Netlify/Beam, and the lint/build of the whole monorepo outside the touched trees, were not run.
- `SMARTVIDEO_CALENDAR_SHARE` on the frontend is read at request time by two `force-dynamic` layouts; it was verified with `next start`. A static export or CDN-cached build of these layouts would not honour it.
