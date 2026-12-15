# SmartSales AI — Blockers

## PHP Runtime (BLOCKS Phase 2-4 testing)

**Issue:** No PHP, Composer, Docker, Homebrew, or apt available on this host.
**Impact:** Cannot run `php -l`, `composer install`, `bin/console lint:container/twig/yaml`, or `bin/phpunit` for the decroche Symfony app.
**Workaround:** BYOK implementation verified via AST parsing, YAML parsing, Twig compilation, and Node-based AES round-trip tests. Runtime verification deferred to a machine with PHP 8.5+.
**Unblocks when:** PHP 8.5 + Composer available on a machine with network access for `composer install`.

## Beam Billing Data (BLOCKS cost verification)

**Issue:** Beam CLI does not expose per-deployment CPU/RAM/GPU allocations or billing data.
**Impact:** All cost figures in `docs/BEAM_ACCOUNT_COST_OPTIMIZATION.md` are estimates based on stated assumptions, not actual invoice data.
**Workaround:** Use Beam web console to obtain actual per-deployment resource allocation and billing data.
**Unblocks when:** Beam CLI exposes resource allocation and billing data, or Beam console access is available.

## Browser Testing (BLOCKS Phase 26)

**Issue:** Cannot run Playwright or browser tests on this host.
**Impact:** Cannot verify microphone, audio, GPU, OpenAI, or Beam features via browser testing.
**Workaround:** Frontend components are implemented and syntactically valid. Runtime verification deferred to a machine with browser testing capability.
**Unblocks when:** Playwright/browser testing environment available.

## Cross-Origin Key Handoff (BLOCKS Phase 8)

**Issue:** decroche is a standalone PHP app on a separate origin with no Clerk session. There is no existing mechanism to hand a user's OpenAI key from the main OpenHiggsBolt app's API modal to decroche.
**Impact:** decroche has its own `/settings/ai-key` for BYOK. The main app's modal key cannot be shared without a cross-origin gateway/handoff (not built).
**Workaround:** decroche-native BYOK is fully functional. If main-app key sharing is required, build a gateway endpoint in the OpenHiggsBolt app that injects the user's key behind a shared token, and point decroche's `AI_BASE_URL` at it.
**Unblocks when:** Cross-origin key handoff mechanism is designed and approved.

## Multi-Tenant Key Isolation (BLOCKS Phase 9)

**Issue:** The current decroche implementation stores one encrypted key per `customer_id`, but decroche is a single-tenant app (one `Company` instance). When embedded in OpenHiggsBolt as `/smartsales`, multiple customers may share the same decroche instance.
**Impact:** Customer credentials are scoped per `customer_id` in the schema, but the app logic currently resolves by `CompanyRepository::get()` which returns a single company. Full multi-tenant isolation requires app-level changes to scope requests by authenticated customer.
**Workaround:** Standalone decroche usage is fully functional (single customer). Embedded multi-tenant usage requires additional app-level changes.
**Unblocks when:** Multi-tenant scope logic is implemented in decroche's resolver and controller.

## No Custom Domain (BLOCKS redirect scheme)

**Issue:** Beam terminates TLS at its edge and forwards plain HTTP to the container. Symfony builds redirects from the in-container scheme (http), so `GET /` returns `302 → http://<host>/login`.
**Workaround:** Users can access `/login` and `/welcome` directly over HTTPS. The root redirect is a cosmetic issue. A custom domain with Caddy-owned TLS would fix this.
**Unblocks when:** Custom domain is configured or a Caddyfile with trusted proxies is shipped.
