# SmartCut Per-User Editors Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Each paid user of SmartCut sees only their own projects, media, keys and jobs, and the server runs only while someone uses it.

**Architecture:** A dependency-free Node gate is the only public listener. It verifies a short token from the host site, then starts one editor process per user under that user's Linux ID and proxies to it. Upstream editor source is not edited.

**Tech Stack:** Node 24 (`node:test`, `node:http`), tsx (already a devDependency), Clerk, Netlify functions (remix), Next route (GO), Beam.

**Spec:** `docs/superpowers/specs/2026-12-28-smartcut-per-user-design.md`

## Global Constraints

- Beam: `--min-replicas 0 --max-replicas 1 --keep-warm-seconds 300 --cpu 2 --memory 4Gi --cpu-tier shared`, scale to zero. Disk stays 10 GB.
- `MAX_EDITORS=2`, `EDITOR_IDLE_MS=300000`, `USER_QUOTA_BYTES=1073741824`, one export or render at a time.
- Token lifetime 60 s, one use, audience `smartcut`, secret `SMARTCUT_SSO_SECRET` (32+ chars). Session 12 h.
- Paid only: remix `smartvideo_full_access` or `legacy_access`; GO `requireApiEntitlement(ENTITLEMENTS.SMARTVIDEO_GO)`.
- Busy copy: `The editor is busy, try again in a few minutes`. Paused copy: `SmartCut is paused`, button `Resume`.
- No edits under `src/`, `server/`, `desktop/` of the vendored editor. New code goes in `hosted/`.
- `apps/video-agent-studio/hosted/` (remix) and `apps/openchatcut/hosted/` (GO) stay byte-identical.
- Branch `claude/quirky-faraday-weldh6` in both repos. No PR, merge or deploy without the owner's OK. Lint and build before any PR.

## Review Focus

- First open after sleep: parallel requests while an editor starts must wait and start exactly one (Task 3).
- An editor that crashes or runs out of memory: the next request starts a fresh one; the other user is unaffected (Task 3).
- Session expiring mid-edit: the page says to reopen SmartCut instead of failing silently (Task 4).
- An upload crossing the quota, including one with no `Content-Length`: refused with 413 (Task 5).
- The same user in two tabs or on two devices: one editor, one slot (Task 3).

Paths below are relative to `apps/video-agent-studio/` unless they start with `netlify/` or `src/components/`. Run tests with `node --test hosted/`.

---

### Task 1: Tokens and sessions

**Files:** Create `hosted/token.mjs`, `hosted/token.nodetest.mjs`. Pattern: `netlify/functions/_shared/ssoToken.mjs`.

**Produces:** `userKey(sub): string` (sha256 hex, 32 chars); `signToken(sub, secret, now?): string`; `verifyToken(token, secret, now?): {sub,jti,exp}|null`; `signSession(sub, secret, now?): string` (12 h); `verifySession(value, secret, now?): {sub,exp}|null`.

- [ ] **Step 1: Write failing tests** `accepts a fresh token`, `refuses expired, wrong-audience, tampered and short-secret tokens`, `a session value is not accepted as a token and the reverse`, e.g. `assert.equal(verifyToken(signSession('u1', S), S), null)`.
- [ ] **Step 2: Run, expect FAIL** (module not found).
- [ ] **Step 3: Implement** with `node:crypto` only; session key derived from the secret as in `ssoToken.mjs`.
- [ ] **Step 4: Run, expect PASS.**
- [ ] **Step 5: Commit** `feat(smartcut): sign-in tokens`.

### Task 2: User folders and migration

**Files:** Create `hosted/users.mjs`, `hosted/users.nodetest.mjs`.

**Consumes:** `userKey`.
**Produces:** `openUsers(root, {chown, baseUid=20000}): {ensure(sub): {key, uid, dir}, usedBytes(key): number}`; `migrateShared(root): string[]` (moved names).

- [ ] **Step 1: Failing tests** (temp dir, injected `chown`): same `sub` keeps its uid after reopening; two subs get different uids and dirs; `dir` is `<root>/users/<key>` mode `0700`; `migrateShared` moves every entry except `users`, `unassigned`, `registry.json` into `<root>/unassigned` (mode `0700`), and a second run returns `[]`.
- [ ] **Step 2: Run, expect FAIL.**
- [ ] **Step 3: Implement**; `registry.json` written by rename so a killed process cannot truncate it.
- [ ] **Step 4: Run, expect PASS.**
- [ ] **Step 5: Commit** `feat(smartcut): per-user folders`.

### Task 3: Editor process and pool

**Files:** Create `hosted/editor.mjs` (child entry), `hosted/pool.mjs`, `hosted/pool.nodetest.mjs`.

**Consumes:** `ensure()` from Task 2.
**Produces:** `createPool({spawnEditor, max=2, idleMs=300000, now}): {acquire(sub): Promise<{port, secret, key}>, release(key), hold(key), unhold(key), stopAll()}`; `acquire` rejects with `BusyError` when full. `spawnEditor(user): Promise<{port, secret, kill(), exited: Promise}>`.

- [ ] **Step 1: Failing tests** with a fake `spawnEditor`: five parallel `acquire('a')` spawn once; a third user gets `BusyError`; an editor idle past `idleMs` is killed and frees its slot; a held one is not; after `exited` resolves the next `acquire` spawns again and other entries are untouched.
- [ ] **Step 2: Run, expect FAIL.**
- [ ] **Step 3: Implement `pool.mjs`.**
- [ ] **Step 4: Implement `editor.mjs`:** import `startEmbeddedServer` from `../desktop/embedded-server.ts`, start it on `dist/`, then replace the server's `request` and `upgrade` listeners with ones that require header `x-sc-editor: <SC_EDITOR_SECRET>` (403 otherwise), and `process.send({port})`. Run with `node --import tsx`.
- [ ] **Step 5: `spawnEditor` in `pool.mjs`:** `spawn` with the user's `uid`/`gid`, and an env built from nothing: `PATH`, `HOME=<dir>`, `TMPDIR=<dir>/tmp`, `OPENCHATCUT_DATA_DIR=<dir>/data`, `OPENCHATCUT_SETTINGS_FILE=<dir>/settings.env`, `OPENCHATCUT_EDITOR_URL=<public origin>`, `OPENCHATCUT_MAX_ACTIVE_EXPORTS=1`, `BROWSER=none`, `SC_EDITOR_SECRET`. Test: the built env has no key starting `SMARTCUT_` and no `*_API_KEY`.
- [ ] **Step 6: Smoke test** after `npx vite build --config config/vite.config.ts`: a direct request to the child without the header gets 403, with it 200.
- [ ] **Step 7: Commit** `feat(smartcut): one editor per user`.

### Task 4: Gate

**Files:** Create `hosted/gate.mjs`, `hosted/shim.js`, `hosted/gate.nodetest.mjs`, `hosted/shim.nodetest.mjs`.

**Consumes:** Tasks 1 and 3.
**Produces:** `createGate({secret, publicOrigin, siteOrigins, pool}): http.Server`.

- [ ] **Step 1: Failing tests** against a fake upstream:
  - `/health` is 200 and `pool.acquire` is never called; any other path without a session is 401 and never calls it.
  - `GET /_gate/exchange?token=` sets `sc_session` (`HttpOnly; Secure; SameSite=None; Partitioned`), redirects 302 to `/`; reuse is 401.
  - Exchange sends `Clear-Site-Data: "cache", "storage"` unless cookie `sc_last` equals this user's key.
  - Forwarded requests carry `x-sc-editor`; an inbound `x-sc-editor` is dropped; wrong `Host` is 421.
  - Non-GET without same-origin `Origin` is 403; non-GET with `x-sc-user` not equal to the session's key is 409.
  - HTML responses contain the shim with the user key; every response has `Content-Security-Policy: frame-ancestors <siteOrigins>`; `/media/` has `Cache-Control: private, no-store`.
  - `POST /_gate/logout` from a site origin expires the cookie.
  - `BusyError` gives 503 with the busy copy.
- [ ] **Step 2: Run, expect FAIL.**
- [ ] **Step 3: Implement `gate.mjs`**, streaming bodies both ways.
- [ ] **Step 4: Failing shim tests** (stubbed `window`): `fetch` and `XMLHttpRequest` non-GET same-origin calls carry `x-sc-user`; cross-origin calls do not; 409 reloads; 401 shows `Reopen SmartCut to keep editing`. It also tells the framing page (`postMessage`, only to the site origins) `{type:'smartcut.active'}` on pointer or key input, at most every 30 s, and `{type:'smartcut.busy', busy}` when an export starts and finishes, since the site cannot see inside the frame.
- [ ] **Step 5: Implement `shim.js`, run all tests, expect PASS.**
- [ ] **Step 6: Confirm** `grep -rn "sendBeacon\|new WebSocket" src` finds nothing and that no worker sends non-GET requests; if one does, cover it in the shim.
- [ ] **Step 7: Commit** `feat(smartcut): sign-in gate`.

### Task 5: Quota and single export

**Files:** Create `hosted/limits.mjs`, `hosted/limits.nodetest.mjs`; modify `hosted/gate.mjs`.

**Consumes:** `usedBytes`, `pool.hold/unhold`.
**Produces:** `createLimits({usedBytes, quota, pollJob}): {allowUpload(key, req), exportStarted(key, renderId|null), exportFinished(key)}`.

- [ ] **Step 1: Failing tests:** upload over quota is 413, both by `Content-Length` and mid-stream without it; while user A's `POST /export` or `/export/job` job is running, user B's is 409 `Another export is running, try again in a few minutes`; the slot frees when the request ends, when `GET /export/job/<renderId>` reports a status other than `queued`/`running`, or when A's editor exits.
- [ ] **Step 2: Run, expect FAIL.**
- [ ] **Step 3: Implement**; the gate polls the job every 10 s only while the slot is held, and `hold`s that editor.
- [ ] **Step 4: Run, expect PASS.**
- [ ] **Step 5: Commit** `feat(smartcut): quota and export limit`.

### Task 6: Container

**Files:** Modify `Dockerfile.beam`, `docker/beam-entrypoint.sh`, `BEAM_DEPLOY.md`. Create `hosted/main.mjs` (reads env, runs `migrateShared`, starts the gate on 5199).

- [ ] **Step 1:** `Dockerfile.beam` runs `npx vite build --config config/vite.config.ts`, stays root, healthcheck hits `/health`.
- [ ] **Step 2:** `beam-entrypoint.sh` becomes `exec node /app/hosted/main.mjs`. The disk root is traversable but not listable by user IDs (`0711`).
- [ ] **Step 3:** `BEAM_DEPLOY.md`: the deploy command with the Global Constraints flags, secret `SMARTCUT_SSO_SECRET`, a disk snapshot before first start, rollback (redeploy previous, then stop it), and `beam deployment list` to confirm it scales to zero.
- [ ] **Step 4: Verify** `docker build -f Dockerfile.beam .`. If Docker or the Beam CLI is not available here, record that and hand the step to the owner.
- [ ] **Step 5: Commit** `feat(smartcut): run behind the gate on Beam`.

### Task 7: smartvid.app sign-in and pause

**Files:** Create `netlify/functions/smartcut-session.mjs` and `netlify/functions/__tests__/smartcut-session.test.js`; modify `src/components/VideoAgentStudioShell.js`, `netlify.toml`. Patterns: `netlify/functions/smartreports-session.mjs`, `netlify/functions/smartagentsdr-session.js` (paid check).

**Consumes:** `signToken` from `hosted/token.mjs`. Env: `SMARTCUT_SSO_SECRET`, `SMARTCUT_URL`.
**Produces:** `POST /api/smartcut/session` returning `{url}`.

- [ ] **Step 1: Failing tests:** 401 signed out; 403 without feature or `legacy_access`; 503 unconfigured; 200 url starts `<SMARTCUT_URL>/_gate/exchange?token=`. Run `npx vitest run netlify/functions/__tests__/smartcut-session.test.js`, expect FAIL.
- [ ] **Step 2: Implement** the function and its `/api/smartcut/session` redirect; rerun, expect PASS.
- [ ] **Step 3: Shell:** ask for the url only when the studio is opened; add `#/editor/<id>` after exchange; on 403 show the existing upgrade window. Test: opening another studio makes no session request.
- [ ] **Step 4: Pause:** after 5 minutes hidden or 15 minutes without input set the frame to `about:blank` and show the paused copy; count `smartcut.active` messages from the editor origin as input; skip while the last `smartcut.busy` says `busy: true`. Tests use fake timers for both limits and the busy case.
- [ ] **Step 5: Sign-out:** `POST <SMARTCUT_URL>/_gate/logout` with `credentials:'include', mode:'no-cors'` when Clerk signs out.
- [ ] **Step 6:** `npm run lint` and `npm run build` pass; update `src/data/askKb/smartchat.json` and run `npm run docs:studios`.
- [ ] **Step 7: Commit** `feat(smartcut): paid sign-in and idle pause on smartvid.app`.

### Task 8: go.smartvid.app

**Files (OpenHiggsBolt):** Create `apps/openchatcut/hosted/` (copy of Tasks 1-6 and their container edits), `app/api/smartcut/session/route.ts`, `tests/smartcut-session-route.vitest.test.ts`, `tests/smartcut-studio.vitest.test.tsx`; modify `components/SmartChatStudio.jsx`. Pattern: `app/api/smartreports/session/route.ts`.

- [ ] **Step 1: Failing tests:** the same status cases as Task 7 using `requireApiEntitlement(ENTITLEMENTS.SMARTVIDEO_GO)`, and the same pause cases. Run `npx vitest run tests/smartcut-*`, expect FAIL.
- [ ] **Step 2: Implement** route and component changes; rerun, expect PASS.
- [ ] **Step 3: Verify** `diff -r apps/openchatcut/hosted ../remix-new-editor/apps/video-agent-studio/hosted` prints nothing.
- [ ] **Step 4: Commit** `feat(smartcut): per-user editors on go.smartvid.app`.

### Task 9: Proof

**Files:** Create `hosted/proof.mjs`.

- [ ] **Step 1:** `proof.mjs <origin> <tokenA> <tokenB>` creates a project and an upload as A, then as B requests A's project, media, job and `/api/keys`; exits non-zero if any A marker appears.
- [ ] **Step 2:** Run it against a local gate with real editors as root; then as B's uid confirm `cat`, `/proc/<pid>/environ` and a loopback call to A's editor all fail.
- [ ] **Step 3:** Measure memory with two editors and one export. If it exceeds 3.5 GB, set `MAX_EDITORS=1` and tell the owner.
- [ ] **Step 4:** Independent security review of the branch diff.
- [ ] **Step 5:** After the owner approves a staging deploy: run the proof there, check the disk keeps file ownership across a restart, and check the app reaches zero containers within 6 minutes of closing the tab.

**Switch-on (owner's go-ahead needed):** snapshot both disks, set `SMARTCUT_SSO_SECRET` and `SMARTCUT_URL` on both sites and Beam, deploy, merge remix to `develop` and GO to `main`, and stop the legacy `openchatcut` deployment, which is also open to anyone.
