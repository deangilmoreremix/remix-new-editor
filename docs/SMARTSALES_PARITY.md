# SmartSales AI parity with OpenHiggsBolt

Source: OpenHiggsBolt `feature/smartsales-ai` (`b9c18066`, PR 398). Target: this repo. "Ported" means the
OpenHiggsBolt implementation is now here (shared code is copied, studio logic is adapted to this repo's Vite,
vanilla DOM and React stack). "Kept" means this repo already had its own, equivalent implementation.

## Matrix

| Area | Present before | Differed | Action |
| --- | --- | --- | --- |
| Décroche source (`apps/decroche`, upstream pinned `78d172b1`) | yes (older host layer) | yes | Re-synced the whole tree from OpenHiggsBolt (without `vendor/`, `var/`, `node_modules`, `.env.local`, `beam.yaml`, `BEAM_DEPLOY.md`, `Dockerfile.beam`). `UPSTREAM.md` and `host/apply.test.mjs` come from the same source (37 patches, 51 overlay files). |
| Migrations (SQLite/MariaDB), cascade rebuild `Version20261216000000`, `host_sso_replay` `Version20261216000100` | no | yes | Ported. |
| PostgreSQL set `migrations_pgsql` with RLS, `Database/*`, `verify-db.php`, `pg-test.sh` | no | yes | Ported. PostgreSQL is selected only by `DATABASE_URL`; no project is created. |
| Tenant services, `SsoToken`, `SsoReplay(Store)`, `TenantEraser`, `TenantDeleteCommand`, `LogRedactor`, `HostSsoController` logout, `HostKeyController`, locale and console listeners | partly | yes | Ported. |
| Authentication and entitlements (SSO token mint in `netlify/functions/smartsales-session.js`, entitlement check, key token) | yes | no | Kept. The pod verifies the same signed token (`host/sign-token.mjs` ported for tests). |
| BYOK crypto | libsodium secretbox, `ByokHttpClient` | yes | Replaced by AES-256-GCM (`OpenAiKeyCrypto`) with `app:openai-key:rotate`. Old secretbox rows are read under the same base64 32-byte key (`SMARTSALES_OPENAI_KEY_ENCRYPTION_KEY` is still honoured) and converted by the rotate command. `ByokHttpClient` and its `services-byok-decorator` patch were removed. |
| AI path: `OpenAiKeyAuthClient` credential-host guard (`AI_ALLOWED_CREDENTIAL_HOSTS`, https only, no redirects), `ProviderProblem`, 401/429 handling, `Last-Event-ID` refusal, `LanguageModel` JSON catch, `AiProblemListener` | no | yes | Ported. |
| AI agents and prompts byte-identical to upstream | yes | no | Verified by the ported `PromptIntegrityTest` (pinned SHA-256). |
| Browser tools: Local AI, Kokoro, Whisper, recorder, speech | no | yes | Ported (`src/lib/smartsales/browserAI/**`, `src/components/SmartSales/**`). ONNX runtime is served same-origin: `scripts/copy-smartsales-ort.mjs` (run first by `npm run build`) copies the WASM files to `public/smartsales-ort/<version>/` (git-ignored), `vite.config.js` defines `__SMARTSALES_ORT__`, and `netlify.toml` gives the folder an immutable cache header. |
| Academy (22 modules), industries (25), objections (12) | yes | partly | Content module reconciled with OpenHiggsBolt (`lessons.js` practice ids now match `industries.js`). Content test ported. The Academy tab is the React one; Local AI and Free Practice both read the practice context (industry, objection, difficulty, lesson, business, playbook, deal value) from deep links and the Academy. |
| CoachingEngine, storage, reports (PDF, audio replay) | no | yes | Ported with tests. |
| Navigation: hosted-screens allowlist, preferences panel | no | yes | `hostedRoutes.ts`, `preferences.ts` ported. The page has the same seven tabs as OpenHiggsBolt: Free Practice, Local AI, Advanced AI, Academy, Library, Progress, Settings. The duplicate "This device" tab was folded into Progress (the export and delete controls live in its reports). Settings has the preferences, links to the hosted Team, Company, Business profile and Account screens, the modes list, and the Advanced AI key status with Check connection and Remove. Remix pushes the key automatically from the Settings modal when Advanced AI opens (a masked state is shown), so it has no consent checkbox or "use my key" button; OpenHiggsBolt connects the key on request. The hosted pod starts only when the Advanced tab is opened. |
| Lead Finder, Scrapling, Asset Finder to practice | no | yes | Wired end to end. Lead Finder's "Practice sales call" and the Personalization modal's saved leads and Find Business results save a `briefingFromLead` briefing (facts labelled `discovered`) before opening SmartSales. A Scrapling website profile or Asset Finder results already in memory get a "Practice Sales Call" (`PracticeCallAction` in `StepFindBusiness`, `source=scrapling` or `assetfinder`, `briefingFromProfile`). "Practice selling this video" (hub and `VideoPracticeAction`) saves the discovered facts plus the video title. Nothing is fetched or sent to a prospect; AI-assumed facts stay labelled `assumed` (`briefing.ts`). |
| Personalization modal, image and thumbnail templates, video script handoffs | partly | yes | Connected: `CopySuggestionsPanel` image-text chips, `SpokenPersonalizationPanel` video-script handoff. |
| Video Outreach, Teleprompter | partly | yes | Teleprompter transfer now writes the existing `recorder-teleprompter` store; Outreach reads the approved-pitch slot. |
| Video Pages editor | no | yes | Page-copy handoff fills the hero in `src/lib/landingPages/pickerModal.js`. |
| Remotion free video | yes | no | Kept (original component). |
| Runtime configuration, env tables | yes | yes | Pod env docs come with the synced tree. `docker/beam-entrypoint.sh` mirrors the `AI_BASE_URL` default fix only. Other Beam files untouched. |
| Build configuration | yes | yes | Vite `define`, ORT copy step, `.gitignore`, `netlify.toml` header, `fake-indexeddb` dev dependency. |
| Presentation (paper-and-orange) | no | yes | Pod: back to upstream skin (no `host-theme.css`, no `theme-stylesheet` patch). Studio: `smartsales-theme.css` scoped under `.ss-theme`, `ss-*` Tailwind v4 tokens in `global.css`, self-hosted fonts in `public/fonts/smartsales/`, sidebar layout. Buttons stay outline-only (house rule in `outline-buttons.css`); inside `.ss-theme` the neon accent is swapped for the orange accent. |

## Skipped on purpose

- OpenHiggsBolt's Next.js adapters (`/api/smartsales/*` routes, `AdvancedAI`, `ModeSelector`, `SmartSalesSettings`, OpenAI-key service): this repo uses the Netlify function and its own key sync and settings modal.
- Beam deploy files and `scripts/deploy-smartsales-beam.sh`: owned elsewhere.
- Replacing the vanilla Practice library with the React one: it was extended and recoloured instead. The Academy is no longer in this list: the live page mounts the React `SmartSalesAcademy` (per-customer IndexedDB, saved exercise answers and quiz attempts, the store Progress reads) through `mountSmartSales.tsx`. Progress the old vanilla Academy kept under `smartsales.academy.v1` is imported once per customer (completed lesson ids only) and the old key is left untouched. `src/components/SmartSalesAcademy.js` stays only because `SmartSalesDashboard.js` and their tests still import it; the page no longer mounts either.
