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

## What the repo does today (unchanged by this change)

- `src/lib/outreach/audio/audioSearch.js`: `PROVIDERS.freesound = { enabled: false, needsKey: true, reason: 'Needs an agreement with Freesound for commercial use of its API.' }`. No request is made. Freesound-hosted Openverse results are dropped (`fromOpenverseAudio`, and `excluded_source=freesound` on the request).
- `docs/vo-06-rne-parity.md` (VO-07 section): "Freesound stays disabled until its API terms are authorised for commercial use." (Source of the work: OpenHiggsBolt `docs/video-outreach/IMPLEMENTATION.md`.)

The Outreach provider (`src/lib/outreach/audio/audioSearch.js`, `docs/slices/freesound.md`, `docs/free-api-licence-notes.md`) already matches the published terms. Nothing more is safe to build there.

This conclusion is scoped to the disabled Outreach provider. Two other Freesound request paths exist and are NOT covered by that flag, so each needs its own review under the commercial API terms before any commercial deployment sets a key:

- `apps/video-agent-studio/server/plugins/stock.ts`: schedules a Freesound search (`searchFreesound`, key sent as `token`) when `freesoundApiKey` is set.
- `tools/audio/freesound_music.py`: reports itself available when `FREESOUND_API_KEY` is set and then calls the Freesound search endpoint.

Whether either runs depends on the deployment configuration; leaving those keys unset keeps them off.

## Owner action needed

1. Contact Freesound through https://freesound.org/contact/ (UPF is the party named in the terms) and ask for a written commercial API agreement for smartvid.app covering: search plus preview playback in a paid editor, storing or caching previews/downloads for a customer's finished video, request volume, whether one application key (server side) is acceptable or each user must log in with OAuth2, and the credit format Freesound wants.
2. Until a written yes exists, leave `PROVIDERS.freesound.enabled = false`. Do not apply for or use a free key for this product.
3. If approved: build a CC0 plus CC BY filter (never CC BY-NC) and a credit line per sound (creator, source, licence, and a change notice for modified sounds), with tests, behind the existing flag.
