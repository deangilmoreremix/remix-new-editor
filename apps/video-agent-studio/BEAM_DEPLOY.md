# Deploying SmartChat to Beam (SmartVideo lime build)

SmartChat is the OpenChatCut editor in the SmartVideo look. It is a Node server
plus a web UI in one container. Beam hosts it as a service; the SmartVideo host
page loads that URL in an iframe.

This copy lives in `remix-new-editor` and is lime. The OpenHiggsBolt copy (`apps/openchatcut`) is cyan and needs its own Beam app (`smartchat-go`), because the skin is built into the bundle.

**Status: stopped since 2026-12-22.** See "Redeploy behind the sign-in gate". The deploy has to
run on a machine that can reach Beam over gRPC.

## What the container needs

| Need | How it is met |
| --- | --- |
| Node 24.22+, ffmpeg tooling, headless Chrome for server-side Remotion | `Dockerfile.beam` (the upstream Dockerfile: Node 24 plus the Chrome libraries) |
| A writable data directory that survives restarts | Beam durable disk at `/home/node/.openchatcut`. `docker/beam-entrypoint.sh` hands it to the `node` user at boot; a root-owned disk previously failed with `SQLITE_ERROR: unable to open database file` |
| The editor accepts requests that arrive under Beam's hostname | `OPENCHATCUT_EDITOR_URL` (the service's own public URL) and `OPENCHATCUT_ALLOWED_HOSTS` |
| Exactly one instance | SQLite and in-process editor state cannot be shared, so `--max-replicas 1` |

## Where to run this

Beam's CLI speaks gRPC. It cannot run from the sandboxed Claude Code session that
prepared this change, because that session's network proxy does not support gRPC.
Run the commands from your own computer or a CI runner:

```bash
curl -fsSL https://www.beam.cloud/install | sh   # or: pip install beam-client
beam login
beam whoami
```

## Redeploy behind the sign-in gate

`smartchat-remix` was stopped on 2026-12-22. The editor now runs behind `gateway/gateway.mjs`, which lets in only accounts
listed on the SmartVideo side. Everyone listed shares the same projects, saved provider keys and agents on the server, so
list only people you would give the whole server to.

Do these in order, from your own computer.

1. **Merge the gate into `develop`** (the site change) and have this folder checked out at that commit.
2. **Make one secret and set it in both places.** It must be the same value, at least 32 characters.

   ```bash
   SECRET=$(openssl rand -hex 32)
   beam secret create SMARTCHAT_SSO_SECRET "$SECRET"
   netlify env:set SMARTCHAT_SSO_SECRET "$SECRET" --context production --secret   # linked to smartvideo2
   unset SECRET
   ```

3. **Name who gets in** (Clerk user ids from the smartvid.app Clerk app, comma-separated). Empty means nobody.

   ```bash
   netlify env:set SMARTCHAT_ALLOWED_USERS "user_...,user_..." --context production
   ```

4. **Deploy**, from `apps/video-agent-studio`. Same name, port and disk as before:

   ```bash
   beam deploy --dockerfile Dockerfile.beam --name smartchat-remix --port 5199 \
     --cpu 2 --memory 4Gi --cpu-tier shared \
     --min-replicas 0 --max-replicas 1 --keep-warm-seconds 600 \
     --disk smartchat-remix-data:/home/node/.openchatcut:10Gi \
     --secrets SMARTCHAT_SSO_SECRET \
     --env OPENCHATCUT_ALLOWED_HOSTS=.app.beam.cloud \
     --env OPENCHATCUT_EDITOR_URL=https://smartchat-remix-9a261f4-latest-5199.app.beam.cloud \
     --rollout replace
   ```

   `--rollout replace` is required because Beam only attaches a writable disk when the old version is stopped first.
   Check that the printed app address is still `smartchat-remix-9a261f4`. If it is not, deploy again with the new
   `-latest-` address in `OPENCHATCUT_EDITOR_URL`, and set the same address as `VITE_VIDEO_AGENT_STUDIO_URL` in Netlify.

5. **Trigger a production deploy in Netlify** so the functions pick up the two new variables.

Do not run the `vite preview` entrypoint used by the OpenHiggsBolt copy: the editor's server side (project saving, agent
runs) is attached to the development server.

## Check it works

1. Open the Beam address directly, signed out: it must say "Open SmartChat from SmartVideo to sign in".
   `/api/external-agent/bootstrap` must answer 401. If either shows the editor or a token, stop the deployment.
2. On smartvid.app, signed in with a listed account, open the SmartChat tab: the dashboard loads.
3. With an unlisted account: "SmartChat is limited to approved accounts".
4. Import a clip, add it to the timeline, export MP4. Restart the deployment and confirm the project is still there.
5. Try Safari too. The sign-in cookie is third-party inside the tab; if Safari blocks it, give the editor a
   `smartvid.app` subdomain (Beam custom domain) and use that address in both variables.

## Access notes

- Removing someone from `SMARTCHAT_ALLOWED_USERS` stops new sign-ins; an open session lasts up to 12 hours. To cut it off
  at once, change the secret in both places and redeploy.
- Outside MCP clients and agents cannot reach the hosted editor: they have no sign-in cookie.
- Without `SMARTCHAT_SSO_SECRET` the gate refuses every request.

## Rolling back

```bash
beam deployment list
beam deployment stop <deployment id>
```
