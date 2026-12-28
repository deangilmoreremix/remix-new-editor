# Deploying SmartChat to Beam (SmartVideo lime build)

SmartChat is the OpenChatCut editor in the SmartVideo look. On Beam it runs behind a
sign-in gate (`hosted/`): the SmartVideo site signs a paid user in, and the gate starts
an editor for that user alone, under its own Linux user ID. The server runs only while
someone uses it.

This copy lives in `remix-new-editor` and is lime. The OpenHiggsBolt copy (`apps/openchatcut`) is cyan and needs its own Beam app (`smartchat-go`), because the skin is built into the bundle.

## How it behaves

| What | Value |
| --- | --- |
| Editors at once | 1. A second user is told "The editor is busy, try again in a few minutes" (two did not fit in 4 GB during an export) |
| An editor stops after | 5 minutes without a request from its user |
| The server stops after | 5 more minutes without any request (`--keep-warm-seconds 300`), then costs nothing |
| Storage per user | 1 GB. An editor that adds files beyond it, or while the disk has under 512 MB free, is stopped; its user can open it again to delete |
| Exports | One at a time on the whole server |
| Data | Durable disk (10 GB) at `/home/node/.openchatcut`: `users/<id>/` for each user, `registry.json`, and `unassigned/` |

An open editor tab asks the server for work every 30 seconds, so it keeps the server
awake. The SmartVideo page pauses a hidden or idle tab for this reason.

Model and provider keys are per user: each saves their own in the editor's Settings.
Keys given to the server (`--env` or `--secrets`) do not reach any editor.

## Where to run this

Beam's CLI speaks gRPC. It cannot run from the sandboxed Claude Code session that
prepared this change, because that session's network proxy does not support gRPC.
Run the commands from your own computer or a CI runner:

```bash
curl -fsSL https://www.beam.cloud/install | sh   # or: pip install beam-client
beam login
beam whoami
```

## Before the first start of the gate

Only the SmartVideo site can sign users in. Its sign-in changes, `SMARTCUT_SSO_SECRET`
(step 2) and `SMARTCUT_URL` must be live on Netlify before the gate is deployed, or go
live at the same time. Otherwise nobody can open SmartChat.

The first start moves everything the old single shared editor saved (projects, media,
settings and keys) into `unassigned/`, which no user can read. Nothing is deleted, but
take a copy first.

1. Stop the running version and confirm there is a snapshot of the disk:

   ```bash
   beam deployment list
   beam deployment stop <deployment id>
   beam disk snapshots smartchat-remix-data
   ```

   Go on only when the list shows a completed snapshot made after the stop. The Beam CLI
   (0.2.246) can list snapshots but has no command to make one, and it has not been
   checked here that stopping makes one. If there is none, ask Beam how to take one
   before you deploy.

2. **The sign-in secret: made once, used four times.** The SmartVideo and SmartVideo GO
   editors run in the same Beam account, so they share the one Beam secret
   `SMARTCUT_SSO_SECRET`, and both sites on Netlify get the same value. That is safe: each
   token and session is signed for one editor's address, and the other editor refuses it.
   Look first whether it is there already, from the other site's setup:

   ```bash
   beam secret list
   ```

   - **Not listed:** create it (at least 32 characters).

     ```bash
     beam secret create SMARTCUT_SSO_SECRET "$(openssl rand -hex 32)"
     ```

   - **Listed:** use it as it is. Do not create, modify or delete it: that would end every
     sign-in on the other site until its Netlify value and its editor were updated too.

   Either way, `beam secret show SMARTCUT_SSO_SECRET` prints the value to copy into Netlify
   (see "Connect the host app"). Close the terminal afterwards.

## Deploy

From `apps/video-agent-studio`:

```bash
beam deploy --dockerfile Dockerfile.beam --name smartchat-remix --port 5199 \
  --cpu 2 --memory 4Gi --cpu-tier shared \
  --min-replicas 0 --max-replicas 1 --keep-warm-seconds 300 \
  --disk smartchat-remix-data:/home/node/.openchatcut:10Gi \
  --secrets SMARTCUT_SSO_SECRET \
  --env SMARTCUT_PUBLIC_ORIGIN=https://smartchat-remix-9a261f4-latest-5199.app.beam.cloud \
  --env SMARTCUT_SITE_ORIGINS=https://smartvid.app \
  --rollout replace
beam deployment list
beam logs smartchat-remix
```

- `SMARTCUT_PUBLIC_ORIGIN` is the server's own stable address (the one with `-latest-` in
  it, not the per-version address a deploy prints). The gate answers no other host name.
- `SMARTCUT_SITE_ORIGINS` lists the sites that may open the editor, separated by commas.
- Keep `--max-replicas 1`: the editors' databases and the export limit cannot be shared.
- `--rollout replace` is required because Beam only attaches a writable disk when the
  old version is stopped first; expect a short outage on each redeploy.

The server refuses to start, and says why in `beam logs`, if the secret or one of the two
addresses is missing, or if its self-test finds that one user ID can read another's files.

## Connect the host app

Set both of these on smartvid.app (Netlify project `smartvideo2`), for functions, in the
production context, **before merging to `develop`**: that merge deploys production, and
without them SmartChat says it is not available yet.

```bash
SMARTCUT_URL=https://smartchat-remix-9a261f4-latest-5199.app.beam.cloud   # the stable -latest- address
SMARTCUT_SSO_SECRET=...                                                   # the value from step 2
```

The address appears in three places, which must name the same origin:

| Where | If it differs |
| --- | --- |
| `SMARTCUT_URL` on Netlify | Missing or wrong: SmartChat says it is not available yet, or frames another address |
| `SMARTCUT_PUBLIC_ORIGIN` on Beam | The gate refuses every sign-in: tokens are signed for the origin of `SMARTCUT_URL` |
| `frame-src` in `netlify.toml` (in this repository) | The browser blocks the frame. Public pages (`/p`, `/watch`, `/v`) get their own list, without the editor, from `src/lib/landingPages/calendarHosts.js` |

If `beam deployment list` shows another stable address than the one above, change all three.
`VITE_VIDEO_AGENT_STUDIO_URL` is for local development only; production does not read it.

The site's server returns the sign-in address and a one-use token separately. The page frames the address, the gate's page
in the frame asks for the token, and the site posts it there. A token is never part of an address, so opening
`<address>/_gate/exchange` by hand, or with an old `?token=` link, signs nobody in. Site and server must be of the same
version: with only one of them updated, SmartChat says that it did not load.

## Staging checklist (required before real users)

Run every line against the deployed server, signed in with test accounts, before the site
points real users at it. If one fails, stop the deployment and do not go live. None of it has
been checked on Beam yet: it was only run in Docker.

For the lines that need a shell inside the running server: open SmartChat so that it is
awake, take its ID from `beam container list`, then `beam shell --container-id <id>` (not
tried here with a deployed server; if it does not open a root shell, ask Beam).

- [ ] **Root, and able to change user ID.** `beam logs smartchat-remix` shows
      `self-test passed: user IDs are kept apart`. The server does not start otherwise, and
      says why.
- [ ] **Hard links.** The next log line is `fs.protected_hardlinks is 1`. The server only
      reports this; any other value is a stop.
- [ ] **The disk keeps owners and modes across a restart.** In the shell,
      `ls -ln /home/node/.openchatcut/users` shows each folder as `drwx------` with its own
      number, 20000 and up. Wait until the server has scaled to zero, open SmartChat again,
      and see the same numbers and modes.
- [ ] **Host arrives unchanged.** SmartChat opens in the site. "Wrong address" means that
      Beam changes the Host header or that `SMARTCUT_PUBLIC_ORIGIN` is wrong.
- [ ] **User IDs cannot read what Beam put in the container.** In the shell:

      ```bash
      as() { setpriv --reuid=20000 --regid=20000 --clear-groups --no-new-privs -- "$@"; }
      for p in /proc/[0-9]*; do [ "$(stat -c %u $p)" = 0 ] && as cat $p/environ 2>/dev/null; done | tr '\0' '\n'
      as grep -rlsF "$SMARTCUT_SSO_SECRET" /etc /run /var /tmp /home /root /mnt /opt 2>/dev/null
      as find / -xdev -type f -readable \( -iname '*secret*' -o -iname '*token*' -o -iname '*credential*' \) \
        -not -path '/app/*' -not -path '/usr/*' -not -path '/proc/*' 2>/dev/null
      mount | grep -v -E ' (proc|sysfs|tmpfs|devpts|mqueue|cgroup2?) '
      ```

      The first two must print nothing (`echo ${#SMARTCUT_SSO_SECRET}` must print 32 or more,
      or the second one proves nothing). Look at each file the third one lists, and at each
      folder Beam mounted, and make sure that nothing in them is a key or another user's.
- [ ] **Limits.** While an editor is open:
      `for p in /proc/[0-9]*; do [ "$(stat -c %u $p)" -ge 20000 ] && cat $p/oom_score_adj && grep processes $p/limits; done`
      shows 800 and 2048 for the editor.
- [ ] **Memory with one export.** Export a project of a minute or more in 1080p and watch the
      container's memory in Beam's dashboard. It must stay under 4 GB, and SmartChat must
      still answer afterwards. (Docker: 3.4 to 3.6 GiB with a 30-second film, so this is tight.)
- [ ] **AI chat.** With a model key saved in Settings, the agent answers and edits.
- [ ] **render-still.** Project thumbnails appear on the project list, and the agent can look
      at a frame. (In the sandbox this failed for lack of access to Google Fonts.)
- [ ] **Logout.** Sign out of the site with SmartChat open: the editor closes. In the browser's tools,
      the editor's `__Host-sc_session` cookie is gone. Sign in as another user: their own projects show.
- [ ] **Only the editor's own page can sign in.** `curl -i -X POST -d x <address>/_gate/exchange`
      and the same with `-H 'Origin: https://example.com'` both answer 403.
- [ ] **Isolation.** `node hosted/proof.mjs` passes (see "Check it works").

## Check it works

1. `<address>/health` answers `ok`. `<address>/` on its own says "SmartCut opens only inside
   the SmartVideo site": the editor never opens as a tab, only in the site's frame.
2. Sign in to the SmartVideo site, open SmartChat, create a project, upload a clip, add it
   to the timeline and export MP4.
3. With a second account (close the first and wait 5 minutes: one editor runs at a time),
   confirm that none of the first account's projects or media show. `node hosted/proof.mjs
   <address> <tokenA> <tokenB>` checks this from outside: it takes two fresh sign-in tokens
   (60 seconds) of throwaway accounts, takes about 10 minutes, and fails on any leak.
4. Close every SmartChat tab, wait 10 minutes, then confirm it scaled to zero:

   ```bash
   beam deployment list
   beam container list
   ```

   No container of `smartchat-remix` should be running. Open SmartChat again and confirm
   the project is still there. If it is gone, the disk is not attached.

## Stop the old open editor

An older deployment named `openchatcut` (disk `openchatcut-data`) runs the editor with no
sign-in: anyone with its address can open, change and delete what is on it. The gate does not
protect it. **With the owner's go-ahead**, once nothing points at it, stop it:

```bash
beam deployment list                     # the deployment named openchatcut
beam deployment stop <deployment id>
```

Stopping keeps the disk. Do not delete `openchatcut-data` before the owner has confirmed that
nothing on it is needed.

## Rolling back

The previous version has no sign-in: anyone with the address gets one shared editor, and it
takes ownership of every file on any disk it is given. So redeploy it **without the disk**,
to replace the gate, then stop it at once.

```bash
# In a checkout of the last commit before "run behind the gate on Beam":
beam deploy --dockerfile Dockerfile.beam --name smartchat-remix --port 5199 \
  --cpu 2 --memory 4Gi --cpu-tier shared \
  --min-replicas 0 --max-replicas 1 --keep-warm-seconds 300 \
  --env OPENCHATCUT_ALLOWED_HOSTS=.app.beam.cloud \
  --env OPENCHATCUT_EDITOR_URL=https://smartchat-remix-9a261f4-latest-5199.app.beam.cloud \
  --rollout replace
beam deployment list
beam deployment stop <deployment id>
```

The disk and everything on it stay as the gate left them. Do not add `--disk` to this
command: a single open tab would start the old version before you stop it.

If the old version has nonetheless run with the disk, the users' folders no longer belong
to their user IDs. Restoring the disk snapshot is the supported way back; the Beam CLI
(0.2.246) has no command for that, so ask Beam. Repairing the ownership by hand is
unverified: it needs a root shell on the disk, and none has been tried here.
