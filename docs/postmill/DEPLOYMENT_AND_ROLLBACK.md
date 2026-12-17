# Deployment and rollback

> Written 2026-12-16 from the working trees. `remix-new-editor` HEAD `2fa5d8d8513e942d1ce16b63e30b8a0d06e1c0ab` (base `develop`), `OpenHiggsBolt` HEAD `b73133338bcc996636db47b12de9f19f0b207fae` (base `main`); later commits supersede these SHAs, use `git log`. Pinned upstream: `postmill-ai/postmill-app` `21505377e1fdb4560b26856d86c9ab19465953c4` (v1.6.0). This file is identical in both repositories; host-specific facts are in clearly labelled rows or sections. Statuses follow the ladder in `scripts/postmill-tracker-verify.mjs`; where nothing was run, the document says so.

**Nothing described here has been executed.** No Postmill component is deployed; this is the plan the current artifacts support, with the approval gates they were built around.

## Host apps (Netlify)
- Production for `remix-new-editor` builds from `develop` on Netlify project `smartvideo2` (smartvid.app); PRs target `develop` and get Deploy Previews. OHB follows its own base branch (`main`). Deploys and checks are Netlify only.
- What reaches production from this work today: the Openverse proxy and picker, `postmill-session.js` (inert without `POSTMILL_URL`, `POSTMILL_SSO_PRIVATE_KEY`: returns `503 not_configured`), and the adapter modules (no UI reaches them).
- Rollback: revert the merge on the base branch and let Netlify rebuild, or restore the previous deploy in Netlify (publish an earlier deploy). The Openverse route can be disabled by removing the `/api/openverse/*` rule in `netlify.toml`. The handoff function cannot do anything until its env vars are set, so unset them to disable.

## Database (shared Supabase project)
Planned sequence, each step needing explicit owner approval and none yet done:
1. Dry run `services/postmill/db/apply-baseline.sh` (default; touches nothing). It runs every guard and prints the baseline hash.
2. One-time admin SQL creating the `postmill` schema and the `postmill_migrator` / `postmill_runtime` roles.
3. Apply the baseline as `postmill_migrator` with `POSTMILL_APPROVED_MIGRATION=<hash>`; the script refuses if the schema already has tables.
Rollback of the database: the changes are confined to the new schema and roles, so removal is dropping that schema and those roles. **That drop procedure is not written or rehearsed**; it must be reviewed before use. Take a Supabase backup first (backup policy of the project was not inspected).

## Postmill service and broker
Not built into an image or deployed. Intended rollback: stop routing `social.smartvid.app` to the service, remove the handoff env vars from the hosts (which disables entry), and keep the database untouched. Re-enabling is the reverse. The patch set must be re-applied to a fresh copy of `vendor/postmill` for each build (`apply-patches.sh`).

## Release checklist (open)
`npm run lint` and `npm run build` in each host (PR rules), `npm run check:docs` in remix, tracker verifier with `--parity`, no GitHub Actions. See `BLOCKERS.md` for the gates that stop a real release.
