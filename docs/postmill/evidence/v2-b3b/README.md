# Slice B3b evidence: SmartSocial brand (0007 + brand script), planning labels (0011), Postmill v2.0.0

Local rig only, nothing deployed. Tree: `vendor/postmill` v2.0.0 copy with `apply-patches.sh` (patches 0001 to 0011 incl. 0006 as it was in the shared working tree, brand script run, no `SMARTVIDEO_SKIP_BRAND`). Built Nest backend and `next build` frontend, local throwaway Postgres 16 (migrations 0001 to 0003, port 6660) and Redis :6392, local throwaway JWT secret. Chromium via Playwright, 1440x900, deviceScaleFactor 1, dark mode, animations off. Session cookie is a JWT signed with the throwaway secret (`scripts/seed.cjs` creates the users, one organization with setup done and one without, a Bluesky-shaped integration row and three posts). No AI key and no social account was connected.

| screenshot | what it shows |
|---|---|
| `01-login.png`, `01b-register.png` | logged-out login and register (SSO off): SmartSocial logo and wordmark, tab titles `SmartSocial Login` / `SmartSocial Register`; side panel says "Visual calendar, timezone-aware planning" (relabelled by 0011) |
| `02-setup-wizard.png` | setup wizard for an organization without setup done: SmartSocial header, "Connect the social channels you want to plan posts for." The link "Moving from another Postmill workspace? Import it" is intentionally left (import of an export from another Postmill installation, see `docs/postmill/BRAND_AUDIT_V2.md`) |
| `03-dashboard.png`, `04-calendar.png` | dashboard and Posts calendar (week view, first-run tour open). Brand icon in the nav, title `SmartSocial Posts` |
| `05-composer-empty.png`, `08-composer-go-brand.png` | composer with the planning labels: "Repeat (planning only): Never", "Plan for now", "Plan". `08` uses cookie `ss_brand=go` (second host: other icon set, favicons under `/smartsocial/go/`). Known layout problem: the longer Repeat label wraps to three lines in this narrow bar and touches the "Plan for now" button (open item). The orange toast "language preference could not be saved" is a rig artifact (the language endpoint answered an error for the forged session); not investigated |
| `06-settings.png`, `06b-settings-autopost.png` | settings and the Autopost tab ("Autopost (planning only)") |
| `07-agent-panel.png` | agent page with no AI key: "AI is not configured" (the branded greeting is not reachable without a model, so the override text itself is covered by `brand.test.mjs` only) |

`data/login-head-tags.txt`: curl of the served login page head (title, icons) and `/manifest.webmanifest` 404. `data/page-text.json`: visible text of each page and every line that still contains "Postmill" (only the setup import link). `scripts/`: the rig (`seed.cjs`, `shoot.cjs`, `shoot-go.cjs`); they need a built tree at a path you set and are not run by CI.

Compared with the v1.6.0 brand screenshots in `docs/postmill/evidence/ui-parity/screenshots/` (login): same logo, wordmark and icon; the heading font differs because upstream v2.0.0 changed the font, not the brand.

Not captured: the agent greeting with a model, the composer with a connected channel and the repeat/autopost behaviour, emails, both host brands through the real broker iframe on v2.0.0 (login slice evidence covers that path), light mode, mobile. The full UI parity harness (`ui-parity/scripts`) was not re-run: UI parity re-check is deferred to slice 4.
