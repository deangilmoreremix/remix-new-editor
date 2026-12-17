# Openverse integration

Status: images are in both pickers (unit-tested, jsdom only). Audio has a tested client and normalizer, **no UI yet**. Nothing here has been verified in a real browser or against a deployed proxy.

## What exists

| Piece | Where (same in both repos unless noted) |
|---|---|
| Proxy (images, audio, health) | `netlify/functions/openverse.js`, route `/api/openverse/*` in `netlify.toml`, shared `_shared/stockProxy.js` |
| Client + provenance normalizer | remix: `src/features/personalization/shared/personalization/openverseMedia.ts`; OpenHiggsBolt: `src/shared/personalization/openverseMedia.ts` |
| Picker | remix: Openverse tab in `src/cinegen/components/edit/stock-media-popup.tsx` (also used by the personalization `StockMediaPicker`); OpenHiggsBolt: Pexels/Openverse switch in `src/shared/personalization/StockMediaPicker.tsx` |
| Timeline import | remix: `use-media-browser.ts` copies the file and saves credit, licence and licence URL in the asset metadata |

Pexels and Pixabay are untouched apart from their picker sharing the popup; their existing tests pass.

## Rules the code enforces

- Anonymous by default. An optional server token (`OPENVERSE_API_TOKEN`) or `x-openverse-api-key` header is never echoed back.
- Mature content always excluded (`mature=false`), dead links filtered, page size capped at 20.
- **Commercial use only.** The proxy defaults `license_type` to `commercial` and a client can only narrow it (`commercial,modification`), never widen to `all-cc`. Reason: SmartVideo output is business marketing and outreach. The first real search captured during development, run without that filter, returned only `by-nc-sa` results.
- Items without an https file URL or an id are dropped.
- NC media is refused at pick time even if one slips through; ND media is flagged `derivativesOk: false` and `usableInOutput(item, {willEdit:true})` rejects it.
- Provenance kept on every item: creator, creator URL, original page, source catalogue, licence + version + URL, Openverse's attribution string. CC0 and public domain are marked as needing no credit.
- Third-party image hosts are always copied into project storage, never hotlinked.
- Rate limiting is shown to the user as "busy", not as an empty result.

## Measured facts (api.openverse.org, 2026-12-16, anonymous)

- Images and audio search both return 200 with the fields above.
- Anonymous limits reported in response headers: 100 requests/minute burst, 1000/day sustained. Both burst 429s seen while testing cleared within a minute.
- Audio results come from catalogues such as Freesound; `duration` is milliseconds; some items have no thumbnail.

## Test evidence

Fixtures are real response bodies (first two results): `__tests__/fixtures/openverse-images.real.json`, `openverse-images-commercial.real.json`, `openverse-audio.real.json`.

- Proxy: `netlify/functions/__tests__/openverse-proxy.test.js` (6 tests, fake upstream).
- Normalizer/client: `openverseMedia.test.ts` (9 tests).
- Pickers: remix `stock-media-popup.test.tsx`, OpenHiggsBolt `stockMediaPicker.test.tsx` (credit reported on add, NC blocked, rate limit shown).

## Not done

- Audio search, playback, waveform, import and timeline insertion UI (PM-22).
- Filters beyond defaults (aspect, source, size, extension) in the UI; the proxy already accepts them.
- Favourites and collections; unified cross-provider search and deduplication.
- Saving the credit line from the personalization upload zones: `onCredit` is offered by the picker but no host zone stores it yet, so credit is only persisted on the timeline path.
- Real-browser import of a real image into an editable project (PM-21). Third-party image hosts are not reachable from this build environment, so even the copy step is unverified here.
