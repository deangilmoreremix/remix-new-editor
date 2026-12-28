# OpenMontage

**MANDATORY: Read [`AGENT_GUIDE.md`](AGENT_GUIDE.md) before responding to ANY user message.**

Do not act on the user's request until you have read AGENT_GUIDE.md.
It contains routing rules that determine your first action based on what the user asked.
Skipping it WILL cause you to take the wrong action.

Operating instructions live in AGENT_GUIDE.md. The pull request rules below are the only exception.

## Pull request rules (production deploys from `develop` on Netlify)

Netlify project `smartvideo2` (smartvid.app) builds production from the `develop` branch. A PR only gets a Deploy Preview until it is merged into `develop`, and a PR that targets any other branch (such as `main`) never reaches production.

1. **Always open pull requests against `develop`, never `main`.** Check the base branch before and after creating a PR.
2. **Run lint and build before opening a PR, and fix any failures.** Do not open a PR with a failing lint or build.
3. Checks and deploys are Netlify only. Do not add or rely on GitHub Actions.

## Netlify configuration

5. **Edit `netlify.toml` with targeted changes only; never overwrite it with another copy.** A stale copy once dropped 28 redirects, every function setting, the lint and smoke-test build guards and the recording permissions. `npm run check:netlify` (part of `npm run lint`) fails when a critical setting is missing; see `docs/NETLIFY_CONFIG_REGRESSION.md`. Do not add names to `SECRETS_SCAN_OMIT_KEYS` to get a deploy through.

## Keep the docs in step (studios, pages, apps and features)

4. **Every new or changed studio, page, feature or `apps/` folder that is in the side menu must be recorded in the same PR.** Only what is in the menu (`NAV_GROUPS` in `src/lib/studioRoutes.js`) is documented; something started but not yet in the menu stays out of the docs until it is finished and added there.
   - Studio or feature: add or update its guide in `src/data/askKb/<route>.json`, then run `npm run docs:studios`. That rewrites the studio catalog in `README.md`, `docs/STUDIOS_AND_PAGES.md` and `docs/STUDIO_FEATURE_CATALOG.md`.
   - New route in `src/lib/router.js` that is not a studio (alias, redirect, marketing page): add a row under "Other app routes" in `docs/STUDIOS_AND_PAGES.md`.
   - New folder under `apps/`: add a row to the "Bundled apps" table in `README.md` once a menu entry loads it; until then list it in `NOT_IN_MENUS_APPS` in `scripts/generate-studio-docs.mjs`.
   - `npm run check:docs` (also part of `npm run lint`) fails if any of this is missing. Run it before opening a PR and do not open one while it fails.
   - **Merge conflicts in the generated files** (`README.md` and `docs/STUDIOS_AND_PAGES.md` between the `STUDIO-CATALOG` markers, `docs/STUDIO_FEATURE_CATALOG.md`, `src/data/askIndex.json`, `src/data/studioGuideIndex.json`): do not hand-edit them. In the middle of the merge run `npm run docs:resolve`; it settles the conflicts inside the generated parts, regenerates, and stages them. It leaves any conflict in hand-written text for you.
