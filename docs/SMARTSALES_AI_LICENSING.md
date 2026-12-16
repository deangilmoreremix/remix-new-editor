# SmartSales AI — Licensing and Attribution

SmartSales AI (`#/smartsales`) is the vendored Décroche application (`apps/decroche/`) plus a SmartVideo host layer.
This document states what is licensed how, where the corresponding source lives, and what needs legal review before
public production deployment.

**Read this before deploying to production.** Two items are flagged for legal review at the end; neither blocks
development or a private deployment.

## 1. The covered application: Décroche

| | |
|---|---|
| Upstream | https://github.com/mbetixio/decroche |
| Copyright | © 2026 Mathieu Bernard, Etixio |
| License | **AGPL-3.0-or-later** (`apps/decroche/LICENSE`, kept verbatim) |
| Vendored commit | `78d172b1e50d71d16f8e23b9a91592b6baee9bed` (`main`, 2026-11-17) |
| Our modifications | the host layer in `apps/decroche/host/` (applied at build time), `Dockerfile.beam`, `docker/beam-entrypoint.sh`, and the extra migration the host layer needs |

AGPL-3.0 §13: if users interact with a modified version over a network, that version must offer them its
corresponding source. SmartSales AI is exactly that: a modified Décroche served to customers.

### What must be published

The **corresponding source of the covered work**: the Décroche tree as we actually run it, meaning upstream at the SHA
above **plus** the host-layer patches actually applied by `host/apply.mjs`, plus `Dockerfile.beam`,
`docker/beam-entrypoint.sh`, the new migration, and build instructions. `host/apply.mjs` makes this practical: the
patched tree is a deterministic function of the vendored tree and the overlay.

### What does not have to be published

- The private SmartVideo repository, its other studios, backend and customer data. SmartSales AI reaches SmartVideo
  only through documented interfaces: the signed sign-in handshake (`netlify/functions/smartsales-session.js` → the
  app's `/api/host/sso/exchange`) and the iframe URL contract. Those are interfaces between separate programs, not
  code merged into Décroche.
- **This separation is a design decision, not a legal conclusion.** Whether the frontend page, the session function
  and the host layer form one combined work is a question for counsel (flagged below). Keep the boundary documented
  and do not move SmartVideo business logic into `apps/decroche/host/` without revisiting this.

### How to prepare the corresponding source (procedure)

1. From the release commit, export the app: `./scripts/export-smartsales-source.sh <release-sha> /tmp/smartsales-ai-source`.
   The script does steps 1–4 (archive, apply the overlay, verify it, write `MODIFICATIONS.md`) and produces a `.tgz`; it refuses
   to run if the overlay no longer applies or the AGPL text is missing.
2. Apply the overlay exactly as the build does, so the published tree is the running one:
   `cd apps/decroche && node host/apply.mjs --apply && node host/apply.mjs --check`.
3. Add the two files that live outside the patched tree but are required to build the service:
   `Dockerfile.beam` and `docker/beam-entrypoint.sh` (already inside `apps/decroche`), plus `UPSTREAM.md`.
4. Publish that tree (a public repository is simplest, e.g. `smartsales-ai-source`) with `LICENSE` untouched and a
   `MODIFICATIONS.md` listing the host-layer changes, the upstream SHA, and the date.
5. Keep the published tree online at a stable URL for as long as the service runs, and set the app's `SOURCE_URL` to
   it so the footer link at the bottom of every Décroche page points at the real source (upstream already renders
   that link — it defaults to the upstream repository, which is **wrong** once we serve a modified version).
6. Repeat on every upstream update and every release that changes the host layer.

`docs/SMARTSALES_AI_DEPLOYMENT.md` has the release checklist item that enforces step 5 (`SOURCE_URL` must not point
at upstream in production).

## 2. Attribution kept in the product

- `apps/decroche/LICENSE` (AGPL-3.0) — verbatim, never edited.
- `apps/decroche/UPSTREAM.md` — upstream URL, SHA, import date, update procedure.
- `apps/decroche/README.md` — upstream author and project description, unmodified.
- The app footer's source-code link (`SOURCE_URL`) — must be set to our published corresponding source in production.
- The SmartSales AI page and help documentation credit Décroche / Mathieu Bernard as the upstream project.
- The AGPL notice must remain visible in the UI. Do not strip the footer link while rebranding.

Rebranding to "SmartSales AI" is a product-name change on top of an AGPL work, which the license permits; it does not
remove the attribution above.

## 3. Voices and model assets

| Asset | License | Notes |
|---|---|---|
| Kyutai Pocket TTS — **code** | MIT | `https://github.com/kyutai-labs/pocket-tts` |
| Kyutai Pocket TTS — **model weights** | CC-BY-4.0 | attribution required; the app names Pocket TTS as the voice engine |
| English voices (`public/voices/en/`) | CC-BY-4.0 (Pocket TTS built-in voices) | |
| French voices (`public/voices/fr/`) | CC-BY-4.0 | exported with Pocket TTS from **CML-TTS** recordings (https://openslr.org/146/), selected by Kyutai (`kyutai/tts-voices`); each file keeps its CML-TTS recording name |
| `edge-tts` 7.3.1 (fallback voices) | **LGPL-3.0** | installed as a separate Python package in the image (not statically linked into the app); keep it as an installed dependency and ship its license text |

The CC-BY-4.0 voice assets require attribution. `apps/decroche/README.md` already carries it; keep that section when
the docs are regenerated, and repeat the attribution in the SmartSales AI help/credits page.

**No paid OpenAI Realtime voice is used.** The standard experience is browser speech recognition + local Pocket TTS,
with edge-tts as fallback and the browser's own voice as the last resort.

## 4. PHP and JavaScript dependencies

- Symfony 8.1, Doctrine, Twig, Symfony AI, MCP SDK and the rest of `composer.lock`: MIT/BSD/Apache-2.0 family. A
  dependency-license audit (`composer licenses`) should be run in CI before a public release and the result archived
  with the corresponding source.
- Frontend code added to SmartVideo (`src/components/SmartSalesPage.js`, the academy and practice-library modules,
  `netlify/functions/smartsales-session.js`) is SmartVideo's own proprietary code and is **not** part of the covered
  work — see the boundary note above.
- The 22 academy lessons and the 25 industry practice scenarios are original content written for this project. They
  contain no third-party text. Industry pain points and objection wording are generic sales-training material, not
  scraped copies; verify before importing any real business's content (see §5).

## 5. Customer and prospect data

- Practice scenarios marked `simulated: true` are fiction and must stay labelled as such in the UI. Never present a
  simulated budget, objection or personality as a verified fact about a real business.
- Data imported from Lead Finder or Scrapling keeps its provenance; it is customer-owned data processed on the
  customer's behalf, not redistributed.
- Applying AGPL to the application does **not** license customer data. The corresponding-source publication must
  never include databases, transcripts, uploaded company information or generated audio. The export procedure in §1
  takes the code tree only.

## 6. Flagged for legal review before public production

1. **AGPL boundary.** Whether the SmartVideo integration (the React page, the Netlify session function, the host
   overlay) is a separate work or part of the covered application. Current design keeps them at arm's length through
   documented interfaces and publishes the whole modified app; counsel should confirm that this is sufficient, and
   whether the Netlify function must also be published.
2. **edge-tts / Microsoft Edge TTS terms.** `edge-tts` is LGPL-3.0, but it drives Microsoft's consumer Edge
   text-to-speech endpoint. Using that endpoint for a commercial hosted product may conflict with Microsoft's terms
   independent of the library's license. It is only the **fallback** voice here (Pocket TTS is primary; the browser
   voice is the last resort). Either obtain terms clearance, disable the edge-tts fallback in production
   (`EDGE_TTS` unset — the app then falls back to the browser voice), or replace it with a licensed TTS provider.
   Recommended before a paid public launch: ship with Pocket TTS + browser voice and leave `EDGE_TTS` unset until
   cleared.

Also confirm with counsel: the trademark status of the "Décroche" name is irrelevant to our use of "SmartSales AI",
but the upstream author's moral rights in the README/attribution must not be misrepresented.

## 7. Release checklist (licensing)

- [ ] `apps/decroche/LICENSE` unchanged.
- [ ] `apps/decroche/UPSTREAM.md` records the exact upstream SHA actually vendored.
- [ ] Corresponding source exported with the overlay applied, published, and reachable.
- [ ] `SOURCE_URL` in the Beam environment points at that publication, not at upstream.
- [ ] `MODIFICATIONS.md` in the publication lists every host-layer change.
- [ ] Voice attribution present in the app and the help page.
- [ ] edge-tts decision recorded (cleared, or disabled via `EDGE_TTS` unset).
- [ ] `composer licenses` output archived with the release.
- [ ] No customer data in the publication (code tree only).
