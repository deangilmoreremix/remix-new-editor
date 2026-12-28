# SmartCut: each user sees only their own content (design)

Date: 2026-12-28. Status: draft for owner approval. Nothing here is built.

## Intent

SmartCut (the hosted OpenChatCut editor, shown inside SmartVideo) has no users. Anyone with its address gets the whole editor,
including other people's projects and saved AI keys. Each signed-in customer must see and change only their own projects, media,
settings, keys, jobs and agent history, on smartvid.app and go.smartvid.app.

Why this approach: the owner chose to teach the editor about users (one process serving everyone) for low running cost, knowing
that one missed spot can leak data and upstream updates get harder.

The owner also chose to keep both editors online while this is built. Until the switch-on step, they stay open to anyone with the address.

## Goals

- No request, background task or browser tab can reach another user's data.
- A missed spot fails with an error, not with shared data.
- Run locally (no `OPENCHATCUT_HOSTED`), the editor behaves as it does upstream.

## Non-goals and anti-goals

- No sharing or teamwork between users, no admin view, no new billing.
- Not a sandbox against a hostile user who finds a code execution flaw: all users share one process and one machine account.
- Anti-goal: switching hosted mode on with any item in the work list unfinished.

## Constraints

- The server code in `apps/video-agent-studio/server` (remix) and `apps/openchatcut/server` (GO) is identical today. Keep it so.
- One container, one durable disk, at most one replica (SQLite).
- Identity comes from Clerk. The two sites use different Clerk instances and separate deployments, so user IDs never meet.

## Approaches considered

1. Sign-in gate with a separate editor process per user. Strongest separation and least code change; memory limits how many can edit at once.
2. A separate Beam machine per user. Strong and scales; more to manage, costs per active user.
3. **Chosen: users inside one process.** Cheapest to run; the most code to change.

An inventory of the code (below) shows approach 3 is much larger than first described: keys, database connections, job queues,
caches and several routes are shared, beyond the storage folders. It is worth re-reading this choice against approach 1 before approving.

## Design

### 1. Hosted mode

`OPENCHATCUT_HOSTED=1` turns everything below on. Without it nothing changes.

Hosted mode serves a built copy of the editor through the existing embedded server (`desktop/embedded-server.ts`, which already
runs the same server plugins without Vite). The Vite dev server is not exposed: it serves source files and, by default, the upload folder.

### 2. Signing in

- The host site's server (a Netlify function on remix, a Next route on GO) checks the Clerk session and access to the studio,
  then returns `<editor>/_gate/exchange?token=…`. **Paid users only (owner's decision, 2026-12-28):** remix requires the
  `smartvideo_full_access` billing feature or `legacy_access` (the rule in `src/lib/clerkEntitlements.js`); GO requires
  `smartvideo_go` or the super user, checked with `requireApiEntitlement` as its SmartReports session route does. Anyone else gets 403.
  Access is checked when a token is issued, so it can outlive a cancelled plan by up to the 12-hour session. The token is signed with a shared secret, lasts 60 seconds and works once.
  Reuse the format in `ssoToken.mjs`.
- The editor verifies it and sets a session cookie: `HttpOnly; Secure; SameSite=None; Partitioned`, 12 hours.
  `Lax` would not be sent inside the frame; this is the fault SmartReports has now.
- Every other request, including websocket upgrades, needs that cookie. No cookie: 401. The only exception is `/health`.
- **Builder's proposal, needs the owner's DNS:** serve each editor from a subdomain of its site (`editor.smartvid.app`,
  `editor.go.smartvid.app`). The cookie is then same-site, so it does not depend on third-party cookie support, which is doubtful in
  Safari (not verified). Staging uses the same kind of address. If Beam cannot serve a custom domain, fall back to the cookie above and test Safari.
- The existing loopback and Host checks stay as a second layer.
- Writes still require a same-origin `Origin`, so another site cannot use the cookie.

### 3. One "user space" per user

- `server/user-context.ts` holds the current user in `AsyncLocalStorage`.
- In hosted mode `runtimeProfile()` returns that user's profile, rooted at `<data>/users/<hash of user id>/`
  (data, media, settings file). It throws if there is no user.
- `userState(init)` replaces every module-level value that holds user data:
  `const jobs = new Map()` becomes `const jobs = userState(() => new Map())`. Each user gets their own instance.
  This covers the key store, SQLite connections, job stores, queues, caches and session tables.
- Values computed once at start from user paths become functions.
- Server environment keys never enter a user's key store. Each user adds their own keys in the editor's settings.
- A check in `npm run lint` fails on any new module-level mutable value in `server/` that is not on a reviewed allow list.

### 4. Work outside a request

- Queued and timed work is bound to the user who queued it (`AsyncResource.bind`), so one user's queue cannot run as another.
- Boot tasks (job recovery, clean-up) loop over the user folders and run each inside that user's context.
- Shared clients and child processes are not created lazily inside a request unless they hold no user data.
- Each user space closes its database and timers after 30 idle minutes.

### 5. Turned off in hosted mode

These cannot be separated safely in one process. Their routes answer 404 and their buttons are hidden:

- Codex, Claude Code and Copilot agents (they use the server's own logins and can read server files)
- External MCP, connect-client, the MCP token bootstrap, command line bridge
- Mobile upload (it opens its own server)
- Import from a server path, browsing server folders, directory watch
- Moving the data or media folder, `AGENT_IMPORT_ROOTS`, `PROXY_URL`, skills folder settings
- Skill install and skill execution, JianYing export, importing a local Grok login

The built-in agent using the user's own API key stays.

### 6. Settings that reach the network

Hosted mode accepts only the built-in provider addresses. Custom `*_BASE_URL` values, unsaved address overrides in key tests and
`PROXY_URL` are refused. This is a decision made for this design: `safe-public-fetch` only does GET and HEAD, so guarding arbitrary
addresses would mean a new network transport.

### 7. Media, rendering and limits

- Uploads are served only by the upload handler, from the caller's folder. There is no shared `public/media/uploads`.
- Unsafe or nested names are refused rather than passed on.
- Server rendering uses one working folder per render, holding only that user's media. One render at a time to start.
- Upload receipts and handoff tokens carry the user.
- Each user gets a disk quota (default 2 GB) and at most one running render and export. These are defaults to confirm.
- R2 and other shared storage settings are ignored unless the user supplied them.

### 8. In the browser

IndexedDB names, localStorage and sessionStorage keys and lock names are prefixed with a hash of the user ID, so two people on one
computer do not see each other's work. Media and preview responses are sent `Cache-Control: private, no-store`.

### 9. Existing content

The 4 projects on the remix disk (and anything on GO) are moved to `<data>/unassigned/`, which no route reads.
They are assigned to an account only when the owner says whose they are. Nothing is deleted.

## Proof before switching on

- A two-user test starts the hosted server, creates data as A, then as B calls every mounted route (about 70), with A's IDs and
  file names where a route takes one. Any response containing A's data fails. A new route without a case fails the test.
- The same test runs A and B concurrently with queued jobs, to catch context mix-ups.
- A boot test with two users' unfinished jobs checks each is recovered into its own store.
- A browser test signs in as A, then B, in one browser profile.
- An independent security review of the finished change.

## Rollout

1. User context, gate and `userState`, with hosted mode off.
2. Convert the work list; add the lint check and the two-user test.
3. Host-site token endpoints and iframe wiring.
4. Deploy a staging copy with a fresh disk; run the proofs there.
5. Snapshot the live disks, move existing content to `unassigned/`, switch on for remix, then GO.

Rollback: redeploy the previous version and take it offline. The old editor must not be run against the new per-user disk layout while public.

Deploying needs a new container image. `BEAM_DEPLOY.md` says the Beam CLI cannot run from a sandboxed cloud session. The first
step confirms this; if it still holds, staging, disk snapshots and switch-on are run by a person or a CI runner from a written runbook.

## Keeping up with upstream

Upstream updates can add new shared state or routes. Every update must pass the lint check and the two-user test before deploy.

## Work list from the code inventory

Paths are relative to the app folder. Found by reading code; nothing was run.

- **Set once at start:** `runtime-profile.ts` (`activeProfile` and its defaults), `keystore.ts`, `xai-oauth-session.ts`, `editor-auth.ts`
  (one MCP token), `plugins/extension-store.ts`, `skills-files.ts`, upload folder from `cwd` in `media-dir.ts` and
  `external-agent/jianying-export.ts`; environment overrides in the Docker image that force one data folder for all.
- **Shared state:** `storage/sqlite-store.ts`, `semantic-vectors.ts`, `fulltext-search.ts`; `agent-runs/*`;
  `plugins/generation-job-store.ts` and `generation-job-lifecycle.ts` (jobs readable and deletable by ID); export jobs, scene detection,
  derivative queue, preview and media caches, upload hydration maps (keyed by file name), object tracking, upload-post,
  `external-agent/broker.ts` and `mcp*.ts`, `listening/media-delivery.ts`, `claude-code/resume-store.ts`, model download state.
- **Outside a request:** `derivative-queue.ts` pump, lazy singletons, timers, boot recovery in `storage-lifecycle.ts`,
  `agent-runs/routes.ts`, `generation-jobs.ts`, `xai-oauth.ts`, `model-packs.ts`, export and upload clean-up, legacy sync in `upload-routes.ts`.
- **Around the middleware:** `mobile-upload-service.ts`, the HMR websocket, Vite static and `/@fs`, `public/` fall-through,
  `remotion/serve-bundle.mjs` (one media link shared by all renders), handoff uploads, `plugins/resource-preview.ts` without a token.
- **File, command and network access:** `plugins/local-media.ts`, `agent-local-media.ts`, `media-references.ts`, `plugins/settings.ts`,
  `plugins/llm-proxy.ts` and `proxy.ts`, `key-probes.ts`.
- **Browser:** the IndexedDB stores under `src/persist`, `audio`, `export`, `media`, `geometry`, `captions`; run and agent settings in localStorage.

**Not yet checked:** `desktop/` and `cli/` internals, most provider modules, `safe-public-fetch.ts`, path traversal route by route,
object-tracking cache keys, anything at run time. The first build step extends the inventory to these.

## Open questions for the owner

1. Whose are the 4 existing projects?
2. How many users per site, in total and at once? The service is 2 CPUs, 4 GB of memory and a 10 GB disk: five users at 2 GB fill
   it. A large number means a bigger disk, queue limits, and possibly a different approach than one process.

## Left to the builder

Names, file layout, how buttons are hidden, and the order of work inside each rollout step.
