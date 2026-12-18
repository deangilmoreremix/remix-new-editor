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
| `host/` | SmartVideo integration: Clerk-backed single sign-on (no Décroche login page), per-customer tenant provisioning and isolation, per-tenant BYOK keys, health check, framing policy, OpenAI provider defaults, the coaching dashboard's training summary, and the practice deep links' scenario preparation. Applied to the build copy by `host/apply.mjs` (fail-closed, 44 anchored patches + 60 overlay files: new `src/Host/` classes, SQLite and PostgreSQL migrations and PHPUnit tests). See `host/README.md`. |
| `Dockerfile.beam` | Beam-compatible single container (FrankenPHP + SQLite on the Beam durable disk + Pocket TTS), healthcheck, migration-on-boot. |
| `UPSTREAM.md` | This file |
| `src/Ai/OpenAiKey*.php`, `CredentialUrl.php`, `TenantCredentialProvider.php`, `src/Controller/AiKeyController.php`, `src/Command/RotateOpenAiKeyCommand.php`, `config/packages/smartsales_byok.yaml` | BYOK: the one `ai.http_client` decorator (destination allow-list, no redirects, fail closed), AES-256-GCM key storage with rotation, the write-only `/settings/ai-key` page. New files; upstream's `services.yaml` and `SettingsController` are untouched |

### Local deviations in upstream files (not host-layer patches)

Kept deliberately small; re-apply after an upstream rsync (`git diff` against the import shows them): `templates/settings/company.html.twig` (link to the key page), `translations/messages.{en,fr}.yaml` (`settings.ai_key.*`), `docker/entrypoint.sh` (warn instead of exit when `AI_API_KEY` is empty), `.env`, `.env.docker.dist`, `.env.test` (`AI_PROVIDER_MODE`, `OPENAI_ENCRYPTION_KEY*`, `AI_ALLOWED_CREDENTIAL_HOSTS`), `BEAM_DEPLOY.md` and `beam.yaml` (Beam notes). The stylesheet, logo, manifest, theme colours and landing page stay byte-identical to upstream (paper `#f6f5f1`, orange `#cf4019`); the hosted app takes this app's own palette (SmartVideo neon lime on near-black, lime #d9ff00 accent) from the overlay file `host/overlay/assets/styles/host-theme.css`, loaded after `app.css` by the `theme-stylesheet` patch.

Provider-path hardening and its test seams (all BYOK-side, none touches a prompt; `tests/Unit/Ai/PromptIntegrityTest.php` pins the SHA-256 of 19 prompt/tool files and `config/packages/ai.yaml` to the upstream import):

- `src/Ai/LanguageModel.php`: `answer()` also catches `\JsonException`. A 200 or a redirect body that is not JSON used to escape as an uncaught exception (an HTTP 500 page); it is now the same `ModelException` as any other provider failure.
- `src/Ai/OpenAiKeyAuthClient.php` (new in the BYOK port) additionally: refuses any `Last-Event-ID` request (`EventSourceHttpClient` otherwise silently re-sends a billed completion after a dropped stream and splices the answers), watches the response status (401 marks that key rejected for the request and for the tenant, 429 makes that one key rest for `Retry-After`, 1 to 120 s, in `cache.app`). `ProviderProblem`, `TenantCredentialStatus`, `EventListener/AiProblemListener` and the `ai.problem.*` / `settings.ai_key.invalid` translations turn that into a user-facing message instead of "the model is unreachable".
- Test-only: `config/services.yaml` and `config/packages/framework.yaml` `when@test` blocks (platform factory `App\Tests\Fake\TestPlatform`, `ai.http_client` timeout from `PROVIDER_TEST_TIMEOUT`, `cafile` from `PROVIDER_TEST_CA`); `tests/Support/{provider-server.mjs,ProviderServer.php,ProviderScripts.php,CallDriver.php,live-check.mjs}`. Nothing under `src/` reads `PROVIDER_TEST_*`, and `ProviderTestIsolationTest` proves a prod kernel ignores them. There is no `http://` allowance for the credential: the controlled provider is real TLS with a throw-away certificate trusted only in the test environment.

## How to update from upstream

```bash
# from the repository root, on a feature branch
git clone --depth 1 https://github.com/mbetixio/decroche /tmp/decroche-new
rsync -a --delete --exclude '.git/' --exclude '.github/' --exclude 'host/' --exclude 'UPSTREAM.md' \
      --exclude 'Dockerfile.beam' --exclude 'docker/beam-entrypoint.sh' /tmp/decroche-new/ apps/decroche/
# see which anchors are pending for the new upstream tree (51 patches, 63 overlay files). The build applies them; the repository
# keeps upstream files pristine. A changed anchor is reported by file and patch id, and fails the Docker build.
node apps/decroche/host/apply.mjs
# prove the overlay still applies cleanly, on a copy:
node --test apps/decroche/host/apply.test.mjs
```

Record the new upstream SHA here and in `docs/SMARTSALES_AI_LICENSING.md`. Never copy `.git` or `.github` in.
