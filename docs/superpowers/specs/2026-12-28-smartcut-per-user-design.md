# SmartCut: each user sees only their own content (design)

Date: 2026-12-28. Status: approved by the owner, keeping the current server size. Nothing here is built.

## Intent

SmartCut (the hosted OpenChatCut editor, shown inside SmartVideo) has no users. Anyone with its address gets the whole editor,
including other people's projects and saved AI keys. Each signed-in paying customer must see and change only their own projects,
media, settings, keys, jobs and agent history, on smartvid.app and go.smartvid.app.

The owner expects only a few people to edit at the same time, and chose to keep both editors online while this is built.
Until switch-on they stay open to anyone with the address.

## Goals

- No request or browser tab can reach another user's data.
- Little change to the upstream editor, so updates stay easy.
- Run locally, the editor behaves as it does upstream.

## Non-goals and anti-goals

- No sharing or teamwork, no admin view, no new billing.
- Anti-goal: switching on before the two-user proof passes.

## Constraints

- One container, one durable disk, at most one replica (SQLite).
- The server code of the two copies (remix `apps/video-agent-studio`, GO `apps/openchatcut`) is identical today. Keep it so.
- The two sites use different Clerk instances and separate deployments.

## Approaches considered

1. **Chosen: a sign-in gate, with a separate editor process for each user.** Strong separation with little editor change.
   Memory limits how many can edit at once.
2. A separate Beam machine per user. Stronger and handles more people; more to manage, costs per active user.
3. Teach one editor process about users. Cheapest to run for many users, but keys, databases, queues, caches and several routes
   are shared today and each would need changing; one missed spot leaks data. An inventory and draft design are in git history
   (commit `04992e797`).

## Measured memory

Built editor served by `desktop/embedded-server.ts`, empty data, Node 22, this repo's `develop`:

| | Memory |
|---|---|
| Idle | 0.2 to 0.25 GB |
| Just after a browser opens it | 1.1 to 1.3 GB |
| Two minutes later | 0.6 GB |
| Current Vite dev server, idle / open | 1.25 / 2.2 GB |

Not measured: exporting or rendering a video, large media, a real project, start-up time.

## Design

### 1. The pieces

- **Gate:** a small Node server, the only thing listening publicly. It checks sign-in, starts and stops editors and forwards requests.
- **Editor:** the built editor served by `desktop/embedded-server.ts` (not the Vite dev server), one process per active user.
  That server was written for the desktop app: it accepts only loopback peers, can move to another port if its own is taken, and
  trusts any `*.app.beam.cloud` host. The hosted start-up must give each editor a fixed port and tighten the host check.

### 2. Signing in

- The host site's server (Netlify function on remix, Next route on GO) checks the Clerk session and access, then returns
  `<editor>/_gate/exchange` and, apart from it, a token: signed with a shared secret, 60 seconds, one use, in the format of
  `ssoToken.mjs`. The gate's page at that address takes the token by postMessage from the site around it and posts it to the gate.
  (Changed after the final review: with the token in the address, a frame on a public page could sign another user's editor in.)
- Paid users only: remix requires the `smartvideo_full_access` feature or `legacy_access`; GO requires `smartvideo_go` or the
  super user (`requireApiEntitlement`). Anyone else gets 403.
- The gate sets an `HttpOnly; Secure` session cookie, 12 hours at most. Signing out of the site calls the gate to end it, so
  the next person at a shared computer cannot reopen it. A sign-out the page never sees (closed browser) leaves it until expiry.
- Proposal: serve each editor from a subdomain of its site (`editor.smartvid.app`, `editor.go.smartvid.app`) so the cookie is
  same-site. Needs DNS records and Beam custom-domain support (unchecked). Otherwise use `SameSite=None; Partitioned` and test Safari.
- No session: 401 on every path except `/health`. Writes require a same-origin `Origin`.

### 3. Keeping users apart on the machine

- The gate runs as root. Each user gets a permanent Linux user ID and a folder readable only by that ID.
- Each editor runs under that ID with its own home, data folder and settings file, and a clean environment:
  no gate secret, no shared provider keys, no shared agent logins.
- Editors listen on loopback only, and each requires a secret header that only the gate knows. Without it, one user's editor could
  call another's (for example through a custom AI provider address).
- The gate removes any copy of that header arriving from outside.
- Because the operating system separates users, server file browsing and the coding agents reach only the user's own files.
  They stay as upstream has them; mobile upload will not work hosted, so its button is hidden.
- Temporary and render folders are per user. `remotion/serve-bundle.mjs` shares one media link today and must be checked.

### 4. Capacity

- **Owner's decision: keep the current server** (2 CPUs, 4 GB, 10 GB disk). `MAX_EDITORS` was 2, and only one export or render
  runs at a time. Measured: two editors plus an export went past 3.5 GB, so `MAX_EDITORS` is 1.
- An editor stops after 5 minutes without requests, unless it holds the running export.
- When full, a new user sees "The editor is busy, try again in a few minutes".
- Disk: 1 GB per user (builder's proposal), about 8 users on the 10 GB disk after the existing data. The gate refuses uploads
  over the quota and new users when the disk is nearly full. Nothing is deleted automatically, including for lapsed customers.
- The gate's `/health` does not start an editor.

### 4a. Runs only while someone is using it (owner's requirement)

Same Beam cost settings as the other apps: `min-replicas 0`, `max-replicas 1`, scale to zero, shared CPU tier, 2 CPU, 4 GB,
`keep-warm-seconds 300` (as agentsdr; SmartCut is 600 today). No always-on process anywhere.

- Editors start only on a signed-in request. Health checks and strangers never start one.
- The site loads the frame only when the user opens SmartCut; nothing else (menus, badges, prefetch) calls the editor.
- An open tab can keep the server awake by polling. So the site unloads the frame after 5 minutes hidden or 15 minutes without
  input, unless an export is running, and shows "SmartCut is paused" with a Resume button.
- The server may stop 5 minutes after the last request, so closing the tab during an export can cut it off.

### 5. In the browser

All users share the editor's web address, so one user's browser data and open tabs must not carry over to the next.

- The editor copies every locally stored entry to the server at start-up (`src/persist/sharedKv.ts`). So when a different user
  signs in, the exchange response sends `Clear-Site-Data: "cache", "storage"`. The builder must first confirm that nothing exists
  only in browser storage; if something does, namespace it by user instead.
- A tab left open by A would otherwise send requests with B's cookie. The gate adds a small script to the page that stamps each
  write with the tab's user; the gate refuses a write whose stamp does not match the cookie, and the tab reloads.
- Media responses are `private, no-store`.

### 6. Existing content

The 4 projects on the remix disk (and anything on GO) move to a folder no editor can read. They are given to an account when the
owner says whose they are. Nothing is deleted.

## Proof before switching on

- Two users on a staging copy: B calls A's project, media, job and key routes with A's IDs and gets nothing of A's.
- A shell as B's user ID cannot read A's folder or process environment, or call A's port.
- Upload, edit, export and an AI request work through the gate.
- Sign in as A, then B, in one browser, with A's tab left open: B sees none of A's work and A's tab can write nothing.
- Memory with `MAX_EDITORS` users, including an export.
- An independent security review.

## Rollout

1. Gate and editor start-up, tested locally.
2. Token endpoints and frame wiring on both sites.
3. Image build and staging copy with a fresh disk; confirm the disk keeps file ownership. Run the proofs.
4. Snapshot the live disks, move existing content, switch on for remix, then GO.

Rollback: redeploy the previous version and take it offline, since it is open to anyone.

Deploying needs a new image. `BEAM_DEPLOY.md` says the Beam CLI cannot run from a sandboxed cloud session. Step 1 confirms this;
if it holds, the deploy steps are run by a person or a CI runner from a written runbook.

## Open questions for the owner

1. Whose are the 4 existing projects?

## Left to the builder

Names, file layout, how the button is hidden, and test tooling.
