# Retaken screenshots

Upstream's screenshots in `apps/agentsdr/docs/assets/screenshots/app/` show the old product name inside the picture (the logo in the
sidebar and some text). Pictures cannot be renamed at build time, so these 33 are retaken from the running, rebranded app and shipped
instead. They have the same file names as upstream's, so `build.mjs` uses an override when one exists and falls back to the vendored file.
The vendored files stay untouched.

Same size as the originals: 1440x900 at 2x (2880x1800), light theme, saved as 256-colour PNG.

## How they were taken

1. Copy `apps/agentsdr` somewhere outside the repository and run `bun brand/rebrand.mjs --apply` there (the same step the Beam build runs).
2. `bun install`, then a scratch PostgreSQL: `bun run db:setup`, `psql -f beam/post-setup.sql` (upstream's schema snapshot lags its code),
   `DEMO_MODE=true bun run db:seed:demo` (the fictional Northwind data).
3. Run the app with `DEMO_MODE=false` and every `PAUSE_*` variable set to `true`, sign in as the demo user, and delete the connected
   OpenRouter / Unipile / R2 / GoLogin rows from `grid_providers` so each Connect page shows its first-time state. Google Workspace stays
   connected for the three email-campaign screens (they are gated behind it).
4. `LOGIN_EMAIL=… LOGIN_PASSWORD=… node tools/retake-screenshots.cjs` (the seeded demo user's sign-in is required; see the other variables at the top of that file). The tool exits non-zero if any screenshot fails.

## Known gaps in the app, not in the pictures

- The Funnel page (`/crm/pipeline`) is missing from `apps/agentsdr`: the root `.gitignore` rule `pipeline/` excludes
  `apps/agentsdr/src/app/crm/pipeline/`. `crm-pipeline.png` was taken with that page restored in the scratch copy.
- A few lines inside the app are not on the rebrand allowlist and still say AgentSDR (for example "Calls placed from AgentSDR..." on the
  WhatsApp integrations page).
