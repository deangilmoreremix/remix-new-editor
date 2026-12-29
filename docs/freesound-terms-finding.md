# Freesound API terms: what is published, and what the repo does about it

Read on 2026-12-29 with WebFetch (the tool returns short excerpts from a small model, so quotes are as returned and are not diffed against the pages; the model also capped each quote at about 125 characters). Not legal advice.

## Plain answer

**Commercial use of the Freesound API without an agreement: NO.** Freesound's own API terms say the free API is for non-commercial use only and that commercial use is negotiated case by case with Universitat Pompeu Fabra (UPF). The repo's Outreach provider therefore stays **disabled**, and no "safe subset" was implemented, because the published terms do not allow a commercial configuration without that agreement (a CC0-only filter does not change the API terms, which are separate from the licence of each sound).

## What was read

| Page | Text (as returned) |
|---|---|
| https://freesound.org/docs/api/terms_of_use.html | "You can use the Freesound API for free only for non-commercial purposes." / "To use the Freesound API for commercial purposes, please contact us using the Freesound contact form" / "Make reasonable use of the API and respect request limits." / "Do not register multiple API keys to circumvent request limitations." / "Credit Freesound and sound creators in accordance with the sounds' licenses." / "Do not use the API to replicate Freesound on another site or present Freesound data as your own." |
| https://freesound.org/help/tos_api/ | "Terms for commercial use of the API will be negotiated on a case by case basis with UPF" / "The number of Freesound API calls you will be permitted to make during any given period may be limited." / "Do not make full copies of the database." / "Make limited intermediate copies of Content only as necessary to perform an activity permitted under these terms." / "You will be provided with one Access Key per Application." / "the license is temporary and may be withdrawn by Freesound at any time." / no service-bureau/timesharing use for end users not logged on to Freesound; no sublicensing of the API. The page does not mention attribution (Content is used "in accordance with the applicable Content license/s") and does not mention OAuth2. |
| https://freesound.org/docs/api/authentication.html | Token authentication "only requires the developer to request an API credential" (key as `token` parameter or `Authorization: Token` header). OAuth2 lets users log in to Freesound from the app and is required for resources marked "OAuth2 required" (uploading, rating). The page does not say whether previews need OAuth2. |
| https://freesound.org/docs/api/resources_apiv2.html | The sound `license` field values are "Attribution", "Attribution NonCommercial", "Creative Commons 0" (filterable). `previews` holds mp3 (about 128 and 64 kbps) and ogg (about 192 and 80 kbps) URIs. Sound download and pack download are marked "OAuth2 required" and return the original file. Limits are per user, not per client; the Usage endpoint reports "burst" (last minute) and "sustained" (last 24 hours) counts; no numbers are published on that page. |
| https://freesound.org/help/faq/ | Three current licences: CC0, Attribution (by), Attribution Noncommercial (by-nc). CC0: "you can do pretty much what you want with the sound", including selling it, but "you can't claim you are the author". By-NC: "you can't earn any money with the piece of work you create!" Sampling+ is a former licence from the old site (it also barred "commercial advertisement"); the API now lists only the three above. "you should always mention the original creators of the sounds when you use them." "Some sounds you cannot use commercially, and many of the sounds you need to credit the author." A creator "can give you permission to use the sound outside of the original license." The FAQ does not address commercial API use; for large downloads it points to the Freesound Data Packs Portal. |

## Could not read

- https://creativecommons.org/publicdomain/zero/1.0/ , https://creativecommons.org/licenses/by/4.0/ , https://creativecommons.org/licenses/by-nc/4.0/ : the host does not resolve from this session (outside the allowed network domains), so no sentence is quoted from the licence texts. What this document says about CC0 / CC BY / CC BY-NC comes from the Freesound FAQ above and from the licences as generally known (CC0: no conditions; CC BY: commercial use allowed with credit; CC BY-NC: no commercial use). The Creative Commons hosts must be allowed in the session network to check them.
- Numeric request limits: not published on any page read. The repo has no number either.
- Whether previews (not downloads) may be played to end users of a third-party commercial app: no page read says so. The earlier remix-new-editor note `docs/slices/freesound.md` (read 2026-12-16) reached the same gap.
- Whether the agreement would allow users to bring their own key: not stated. "One Access Key per Application" suggests the application, not each end user, registers.

## Licences and commercial use inside a paid product (once the API itself is authorised)

| Licence (Freesound label) | Commercial use in a paid product | Credit needed |
|---|---|---|
| Creative Commons 0 | Yes (FAQ) | Not required by the licence; courtesy credit is suggested |
| Attribution (CC BY) | Yes, with credit (FAQ: mention the creator) | Yes: creator, source, licence, and a note that the sound was changed (and how) when it is modified (CC BY 4.0 change notice) |
| Attribution NonCommercial (CC BY-NC) | **No** (FAQ) | Yes, and still not allowed commercially |
| Sampling+ (former) | Restricted ("can't make commercial advertisement"); not offered by the API now | n/a |

Re-hosting: the API terms restrict full copies and replicating Freesound; "limited intermediate copies ... only as necessary" is allowed. Nothing read allows a product to store Freesound files for its own library. Downloading the original file needs OAuth2 as the signed-in Freesound user, so every end user would need a Freesound account; per-end-user API keys are not required by any page read, but the one-key-per-Application wording leaves a bring-your-own-key design unresolved.

## What the Outreach provider does (unchanged by this change)

- `src/lib/outreach/audio/audioSearch.js`: `PROVIDERS.freesound = { enabled: false, needsKey: true, reason: 'Needs an agreement with Freesound for commercial use of its API.' }`. No request is made. Freesound-hosted Openverse results are dropped (`fromOpenverseAudio`, and `excluded_source=freesound` on the request).
- `docs/vo-06-rne-parity.md` (VO-07 section): "Freesound stays disabled until its API terms are authorised for commercial use." (Source of the work: OpenHiggsBolt `docs/video-outreach/IMPLEMENTATION.md`.)

The Outreach provider (`src/lib/outreach/audio/audioSearch.js`, `docs/slices/freesound.md`, `docs/free-api-licence-notes.md`) already matches the published terms. Nothing more is safe to build there.

## Every Freesound path, and how each is gated

One switch, **`FREESOUND_COMMERCIAL_ENABLED`**, default OFF (unset, empty, `0`, `false` and `no` all mean off; only `1`, `true`, `yes`, `on` turn it on). Set it only once a written commercial agreement with Freesound exists. It is read from the process environment, not from the in-app key store, so a customer cannot turn it on from a settings page. Entering a `FREESOUND_API_KEY` alone no longer makes any Freesound request.

| # | Path | What it does | State before | State now |
|---|---|---|---|---|
| 1 | `src/lib/outreach/audio/audioSearch.js` (Outreach picker) | Freesound provider; Freesound-hosted Openverse hits dropped | `PROVIDERS.freesound.enabled = false` constant | Unchanged. Its own code constant, separate from the env switch; flipping the env var does not enable it. Enabling it needs a code change plus the CC0/CC BY filter and credit line described below. |
| 2 | `apps/video-agent-studio/server/plugins/stock.ts` `searchFreesound` (`/api/stock-search`, agent tool `search_stock_media`, `kind=audio` or `music`) | Calls `freesound.org/apiv2/search/text/` with the key as `token` | Ran whenever a key was set | Gated. Off: no request; the response has `configured:false` (audio-only) and the warning `Freesound is disabled: no commercial agreement. ...`; the agent tool returns that text as its error. Pexels, Pixabay, Unsplash and Firecrawl are unaffected, so `kind=any` still returns their results plus the warning. On: same request and same result fields as before (`author` = creator name, `description` = sound name). |
| 3 | `apps/video-agent-studio/server/key-probes.ts` page `stock/freesound` ("test connection") | One real search request with the stored key | Ran when a key was entered | Gated (`freesoundProbeBlock`). Off: returns `{ ok:false, message: <disabled message> }`, no request. |
| 4 | `tools/audio/freesound_music.py` (`freesound_music`, listed in `pipeline_defs/cinematic.yaml`) | Search plus MP3 preview download | `AVAILABLE` whenever a key was set | Gated. Off: `get_status()` is `UNAVAILABLE`, `execute()` returns `success=False, error="Freesound is disabled: no commercial agreement. ..."` before any request or key check. On (and key set): same search and download; output still carries `license` and `freesound_url` (creator page link). |
| 5 | Legacy editor library: `lib/utils/media/FreesoundProvider.js`, `lib/constants/library.js`, `globals/stores/media.store.js`, `config/env/all.js` | Audio search through the legacy media library (the `creatives.js` copy is already commented out) | Shown when the per-user feature `revolution:integrations:freesound` was enabled (super admins always) | Gated twice: the provider is only offered when the feature flag **and** `commercialEnabled` are both true, and `FreesoundProvider.getAssets` throws `Freesound is disabled: no commercial agreement.` and makes no request otherwise. In the browser bundle `process.env` is `{}`, so this path is off unless a build defines the variable. |
| 6 | `apps/shotcraft/workbench/src/panels/LibraryPanel.tsx` | A plain link to a Freesound website search filtered to Creative Commons 0 | A link the user clicks | Unchanged: no API call is made by the app. The page it points to is Freesound's own website under its own terms and each sound's licence. `references/sfx-sourcing.md`, which the workbench text and `ATTRIBUTION.md` point to, does not exist in the repo. |
| 7 | Docs and agent text: `skills/pipelines/cinematic/asset-director.md`, `skills/pipelines/explainer/compose-director.md`, `apps/video-agent-studio/src/agent/skills/product-help/references/providers-and-keys.md`, `apps/video-agent-studio/.env.example` | Told agents and users that Freesound is a free fallback | "free" | Updated to say it is off unless the switch is set. |
| 8 | Key and capability plumbing only (`keystore.ts`, `settingsSchema.ts`, `capabilities.ts`, `config/vite.config.ts`, `src/agent/tools/schemas/stock-tools.ts`, vendor icon, `FREESOUND_API_KEY` names) | Store a key, show a "Freesound" routing tag, describe the tool | n/a | No request is made from these. Left as is. The agent can still be offered the Freesound tag when a key is stored, but any search it then runs returns the disabled message (paths 2 and 3). |

Not Freesound API calls and not affected: Openverse, Wikimedia Commons, Pixabay music, and all other providers. Openverse requests still exclude Freesound-hosted items (`excluded_source=freesound`).

Attribution and licence links: every path keeps what it returned before (path 4: `license`, `freesound_url`; path 2: creator and sound name). The stock-plugin result (path 2) has no licence or source link field today, and the sounds can be CC BY (credit needed) or CC BY-NC (not allowed commercially). That gap has to be closed before the switch is turned on for a paid deployment: add `license` and `license_url` / sound page URL to the request `fields`, drop CC BY-NC, and show the credit line. This change does not do that because it would be a new feature while the switch is off.

Tests: `apps/video-agent-studio/server/plugins/stock.verify.ts` (disabled makes no call; the switch, as option or environment variable, restores the search and the creator/sound name; agent tool message; probe block), `tests/tools/test_freesound_music_gate.py`, `lib/utils/media/__tests__/FreesoundProvider.gate.test.js`. Not run in the repository's own runner: `key-probes.ts` `runProbe` itself (the pure `freesoundProbeBlock` it calls is tested).

## Owner action needed

1. Contact Freesound through https://freesound.org/contact/ (UPF is the party named in the terms) and ask for a written commercial API agreement for smartvid.app covering: search plus preview playback in a paid editor, storing or caching previews/downloads for a customer's finished video, request volume, whether one application key (server side) is acceptable or each user must log in with OAuth2, and the credit format Freesound wants.
2. Until a written yes exists, leave `FREESOUND_COMMERCIAL_ENABLED` unset and `PROVIDERS.freesound.enabled = false`. Do not apply for or use a free key for this product.
3. If approved: set `FREESOUND_COMMERCIAL_ENABLED=1` where the agreement applies, then build a CC0 plus CC BY filter (never CC BY-NC) and a credit line per sound (creator, source, licence, and a change notice for modified sounds), with tests, behind the existing flag.
