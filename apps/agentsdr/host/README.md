# SmartAgentSDR single sign-on (host layer)

SmartAgentSDR has **no login page**. People open it from inside SmartVideo with their own account, and access follows what they
bought. Upstream AgentSDR signs in with email + password; this layer replaces that, **at build time**, the same way `brand/` does:
`Dockerfile.beam` runs `bun host/apply.mjs --apply` then `--check` on its own copy, so the files in this repository stay exactly
as upstream wrote them. `--check` fails the build if any patch is missing, so a failed patch can never ship an open login.

```bash
bun host/apply.mjs            # dry run (default): reports, writes nothing
bun host/apply.mjs --apply    # patches in place; only run it on a build copy
bun host/apply.mjs --check    # exits 1 unless login is disabled, setup is closed and the SSO entry is in place
bun test host/
```

## How a customer gets in
1. In SmartVideo the AgentSDR page asks its own server for a session (remix-new-editor: Netlify function `smartagentsdr-session`;
   OpenHiggsBolt: `/api/smartagentsdr/session`). That server verifies the Clerk session, checks the customer **bought SmartAgentSDR**
   (or has legacy access) and has a verified email, then signs a token valid for 60 seconds (`overlay/src/lib/auth/ssoToken.ts`).
2. The page loads `https://agentsdr.smartvid.app/api/auth/sso/exchange?token=…` in its iframe.
3. The pod (`overlay/src/lib/auth/clerkSso.ts`) checks the signature, expiry, audience and that the token was not used before, that
   the browser is loading it **as an iframe from the same site** (a link in an email cannot start a sign-in; `overlay/src/lib/auth/embedCheck.ts`). If a proxy in front of the pod drops the browser's labels, the request must instead carry a `Referer` from a SmartVideo origin, then finds or creates
   the user and their **own private workspace** (a customer never shares data with another) and starts an ordinary session.
   The two sites have separate Clerk instances, so an account from the other site with the same verified email joins the same
   workspace; a second account from the same site with that email is refused.
4. When the session ends the frame shows `SsoRequired` and posts `smartagentsdr:reauth` to its parent, which asks for a new token.

## What is switched off
Email + password (so no sign-in or sign-up), the password-reset and email-verification endpoints (`/request-password-reset`, `/reset-password`, `/send-verification-email`, `/verify-email` answer 404), Google sign-in, and first-run `/setup`
(which would let whoever arrived first create the admin of an empty instance). The pages for them show "Open SmartAgentSDR from
SmartVideo". Only the SmartVideo origins in `hosts.json` may frame the app (`Content-Security-Policy: frame-ancestors`).

## Running inside the SmartVideo frame
Two upstream behaviours assume the app is a full page on its own address, so the same layer fixes them:
- **Connecting LinkedIn / WhatsApp** sends the whole window to Unipile's wizard, which does not work in a frame. When framed it opens in a new tab (it returns to the app there; refresh the SmartVideo tab afterwards), and only takes over the page if the browser blocks the tab.
- **The WhatsApp call recorder extension** only knew `app.agentsdr.ai` and injected its bridge into top-level pages only. It is rebuilt with this app's address (`hosts.json` `appOrigins`) and `all_frames`, both in the app image and in the optional call-worker image (`--only=extension`).

## Operator
Upstream lets the *operator organization* see platform-wide system job logs. `beam/post-setup.sql` creates one at boot, flagged
`initial`, so it can never be a customer's (without it upstream falls back to the OLDEST organization, i.e. the first customer).
People listed in `SMARTAGENTSDR_OPERATOR_EMAILS` become its owners when they sign in; nobody else ever does.

## Configuration (Beam secrets)
`SMARTAGENTSDR_SSO_SECRET`: at least 32 random characters, **the same value** as the SmartVideo servers use to sign
(`SMARTAGENTSDR_SSO_SECRET` in each host). `SMARTAGENTSDR_OPERATOR_EMAILS`: comma-separated operator emails.

## Known limits
- Team invitations are not offered: each customer has one private workspace.
- AI assistants connecting over MCP sign in through the same stub; they need a SmartVideo session first.
- Single-use token ids are kept in memory, which is enough because the pod is a single instance.
