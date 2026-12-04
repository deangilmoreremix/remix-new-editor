# Business Finder: optional Google Maps source

The Personalization modal's business finder searches OpenStreetMap by default. An optional, **off by default** Google Maps source can add phone, website, hours, rating and review count to the results.

## Enable (per environment)
| Variable | Purpose |
|---|---|
| `ENABLE_MAPS_BUSINESS_SOURCE=true` | Turns the source on. Anything else leaves it off. |
| `INTERNAL_FUNCTION_SECRET` or `PERSONALIZATION_DISCOVERY_SECRET` | Shared secret between the API route and the `personalization-maps-businesses` function. Required. |
| `MAPS_WORKER_URL`, `MAPS_WORKER_SECRET` | Optional Beam fallback (`services/maps-business-worker`), used when the in-function browser is blocked or unavailable. |

With the flag off, `/api/personalization/find-businesses/enhance` answers `{enabled:false}` and the finder behaves exactly as before.

## How it behaves
1. The OSM search returns and renders as usual.
2. If the flag is on, the client calls `/api/personalization/find-businesses/enhance` (rate limited to 3 per minute per IP) and merges the result into the visible list. Duplicates are merged and gaps are filled; no OSM result is removed.
3. A consent wall, CAPTCHA or traffic block ends the enhancement for that search (`blocked: true`) and the OSM list stays. There is no anti-detection layer.
4. Two consecutive failures pause the source for 60 seconds (visible in `/api/personalization/provider-status`).

## Always available (no flag)
Website-type classification, rating/review filters in the Advanced view, and **Import CSV** for output from the [local-business-scraper](https://github.com/athm793/local-business-scraper) desktop app.

## Terms
Scraping Google Maps may conflict with Google's Terms of Service. Keep it opt-in and low volume, and decide per deployment whether to enable it.
