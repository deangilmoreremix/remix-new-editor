# SmartSocial in-app rename (patch 0007 + brand layer)

Real headless Chromium on the local rig (patched Postmill frontend and backend, real broker, throwaway Postgres and Redis, simulated Clerk).
Nothing is deployed and the image has not been built with Docker.

- `screenshots/dashboard-smartvid.jpg`, `dashboard-go.jpg`: the dashboard for each host app; the `ss_brand` cookie picks the icon set.
- `screenshots/left-rail-*.png`, `header-wordmark-*.png`: logo and the "Smart" + "Social" wordmark (flat colour for smartvid, gradient for go).
- `screenshots/composer-modal-no-postmill.jpg`: a composer modal with no leftover product name.
- `screenshots/auth-direct-no-handoff.png`: a direct visit with no hand-off shows the plain "open it from SmartVideo" page.
- `screenshots/public-preview-page.jpg`: the public preview page, rendered against a stub backend.
- `data/brand.json`: cookie attributes, icon-link checks and the leftover-text scan.

Left as "Postmill" on purpose: billing and marketing text, "Postmill Templates", "Postmill ID", the liability disclaimer, the CLI package, the
Reel.Farm studio text (its spec compares it with a descriptor), `autopost_description`, `default_agent_description`.
The agent welcome message no longer promises scheduling: it says it plans posts on the content calendar and that nothing is published until approved (English text in every language until translated).
One upstream spec, `designer/export-format.spec.ts` ("retries a transient 504 once"), fails in this sandbox on unmodified upstream files too (a Blob realm mismatch); it does not touch branding.
