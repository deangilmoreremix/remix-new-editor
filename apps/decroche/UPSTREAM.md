# Vendored: Décroche (https://github.com/mbetixio/decroche), shown as SmartSales AI

AGPL-3.0-or-later upstream code (see `LICENSE`) from commit `78d172b1e50d71d16f8e23b9a91592b6baee9bed` (`main`, 2026-11-17),
copied **unmodified** except for the host-layer additions listed below. Upstream's `.git` and `.github` are not included (this project
uses Netlify only, no GitHub Actions).

| | |
|---|---|
| Upstream | `https://github.com/mbetixio/decroche` |
| Default branch | `main` |
| Imported commit | `78d172b1e50d71d16f8e23b9a91592b6baee9bed` |
| Import date | 2026-12-14 |
| License | AGPL-3.0-or-later (`LICENSE`) |
| Method | `rsync` of a clean `git clone --depth 1`, excluding `.git/` and `.github/` (documented vendoring, same as `apps/agentsdr`) |
| Application dir | `apps/decroche/` |
| Runs on | its own container and origin (`smartvideo-smartsales-ai`), framed by `src/components/SmartSalesPage.js` at `#/smartsales` |

Décroche is a Symfony 8.1 / PHP 8.5 / FrankenPHP sales-call rehearsal app: a seller calls an AI client that holds a hidden brief, then a
coach grades the call. It is **not** part of the root npm install or Vite build — keep its dependencies isolated.

## Host layer (new files, not upstream)

| File | Purpose |
|---|---|
| `host/` | SmartVideo integration: Clerk-backed single sign-on (no Décroche login page), per-customer workspace provisioning, and the OpenAI provider defaults. Applied to the build copy by `host/apply.mjs` (fail-closed, anchored patches). See `host/README.md`. |
| `Dockerfile.beam` | Beam-compatible single container (FrankenPHP + SQLite on the Beam durable disk + Pocket TTS), healthcheck, migration-on-boot. |
| `UPSTREAM.md` | This file |

## How to update from upstream

```bash
# from the repository root, on a feature branch
git clone --depth 1 https://github.com/mbetixio/decroche /tmp/decroche-new
rsync -a --delete --exclude '.git/' --exclude '.github/' --exclude 'host/' --exclude 'UPSTREAM.md' \
      --exclude 'Dockerfile.beam' /tmp/decroche-new/ apps/decroche/
# resolve any conflict in the files host/apply.mjs patches (it fails the build when an anchor no longer matches)
node apps/decroche/host/apply.mjs --check
npm test -- apps-decroche
```

Record the new upstream SHA here and in `docs/SMARTSALES_AI_LICENSING.md`. Never copy `.git` or `.github` in.
