# SmartSales AI — Feature Registry

SmartSales AI is a standalone application ported from the upstream Décroche repo
(https://github.com/mbetixio/decroche, commit 78d172b1e50d71d16f8e23b9a91592b6baee9bed,
AGPL-3.0-or-later) and integrated into OpenHiggsBolt as the `/smartsales` studio.

## What the feature does

Décroche is an AI sales-call training application: users practice sales conversations
with AI-driven client agents, receive AI-generated coaching and scorecards, and track
progress over time. SmartSales AI wraps the vendored Décroche application as a Beam
Cloud deployment behind the OpenHiggsBolt (SmartVideo) studio shell.

## Where it lives

| Layer | Path | Notes |
|-------|------|-------|
| Vendored app | `apps/decroche/` (OpenHiggsBolt) | Byte-for-byte copy of upstream Décroche + house color-scheme reskin |
| Beam deploy | `apps/decroche/beam.yaml`, `apps/decroche/BEAM_DEPLOY.md` | Scale-to-zero, min 0 / max 1 replica, keep-warm 300s |
| Next.js studio shell | `src/components/SmartSales/SmartSalesPage.js` (OpenHiggsBolt) | `/smartsales` route, three modes (Free/Local/Advanced) |
| Free practice | `src/components/SmartSales/FreePractice.js` | Scripted branching, browser voice/speech, local scoring |
| Local AI | `src/components/SmartSales/LocalAI.js` | Browser inference UI, WebGPU/WASM detection |
| Advanced AI | `src/components/SmartSales/AdvancedAI.js` | Lazy-loaded Beam iframe, customer BYOK key |
| Academy | `src/components/SmartSales/SmartSalesAcademy.js` | 22 training modules |
| Practice library | `src/components/SmartSales/SmartSalesPracticeLibrary.js` | 25 industries × 12 objections |
| Dashboard | `src/components/SmartSales/SmartSalesDashboard.js` | Local coaching reports, PDF/CSV export |
| Storage | `src/components/SmartSales/Storage.js` | IndexedDB, customer-scoped |
| Beam CLI scripts | `scripts/beam-*.sh` (both repos) | Audit, status, cost, verify-idle, rollback |

## Key code paths

- `apps/decroche/src/Ai/OpenAiKeyCrypto.php` — AES-256-GCM encrypted key storage
- `apps/decroche/src/Ai/OpenAiKeyResolver.php` — per-request key resolution (BYOK overrides env)
- `apps/decroche/src/Ai/OpenAiKeyAuthClient.php` — HTTP client decorator injecting customer key
- `apps/decroche/src/Controller/SettingsController.php` — `/settings/ai-key` (manager-only, CSRF)
- `apps/decroche/migrations/Version20261215000001.php` — customer-scoped key table (`customer_id`)
- `src/access/entitlements.ts` — `SMART_SALES_AI` / `hasSmartSalesAI()` entitlement
- `src/access/SmartVideoAccessProvider.tsx` — `hasSmartSalesAI` in context + `requireEntitlement`
- `src/components/SmartSales/SmartSalesPage.js` — studio shell, mode selector, entitlement gate
- `src/components/SmartSales/AdvancedAI.js` — lazy Beam iframe, Clerk session handoff

## Key design decisions

1. **Byte-for-byte vendor:** The upstream Décroche code is copied without modification except for a design-token reskin (orange → house cyan `#22d3ee`) and Beam deploy files. All 428 upstream files are preserved.

2. **BYOK (bring-your-own-key):** Customers supply their own OpenAI key via `/settings/ai-key`. The key is encrypted at rest (AES-256-GCM, key from `OPENAI_ENCRYPTION_KEY` env) and used per-request instead of the platform `AI_API_KEY`. In BYOK mode (default), the platform key is never used as a fallback.

3. **Scale-to-zero:** The Beam deployment scales to zero replicas when idle. The Beam backend only wakes when a customer explicitly opens Advanced AI mode. Free Practice and Local AI never wake Beam.

4. **Single-tenant per customer:** Encrypted keys are scoped per `customer_id` (nullable for standalone compatibility). No customer can access another customer's credentials.

5. **Clerk SSO:** Customers sign in once via Clerk in the OpenHiggsBolt shell. The SmartSales iframe receives a short-lived signed token via the session endpoint — no long-lived credentials in URLs.

## Dependencies

- Upstream Décroche (AGPL-3.0-or-later) — `apps/decroche/`
- Beam Cloud — backend hosting for Advanced AI mode
- Kokoro.js 1.2.1 — browser voice generation (Free Practice / Local AI)
- Transformers.js + onnxruntime-web — optional browser AI inference (Local AI)
- idb-keyval / native IndexedDB — local training storage
- Clerk — authentication and entitlements

## How to test

1. Start the Next.js dev server: `npm run dev`
2. Navigate to `/smartsales`
3. Verify the studio loads without waking Beam (no Beam network requests in Free Practice mode)
4. Verify the mode selector switches between Free Practice / Local AI / Advanced AI
5. Verify the academy renders all 22 modules
6. Verify the practice library renders 25 industries
7. Verify the dashboard renders with local data (or empty state)
8. Run `scripts/beam-audit-all.sh` to verify Beam deployment state
9. Run `scripts/beam-verify-idle.sh <deployment-id>` to verify scale-to-zero

## Licensing

Décroche is AGPL-3.0-or-later. The corresponding source is available at the upstream repo
(https://github.com/mbetixio/decroche) and at `SOURCE_URL` in `apps/decroche/.env`.
The SmartSales AI integration code in OpenHiggsBolt is separate proprietary code.
