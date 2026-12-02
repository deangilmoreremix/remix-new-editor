# maps-business-worker

Optional fallback for the Business Finder's Google Maps enrichment (`ENABLE_MAPS_BUSINESS_SOURCE=true`).
The Netlify route `/api/personalization/find-businesses/enhance` calls the in-function browser first and this worker only
when that path is blocked or unavailable.

- `POST /scrape` with header `x-api-key: $MAPS_WORKER_SECRET`, body `{keyword, location, limit}` -> `{ok, blocked, rows}`.
- Set `MAPS_WORKER_URL` and `MAPS_WORKER_SECRET` on the Netlify site to enable it.
- Approach ported from [athm793/local-business-scraper](https://github.com/athm793/local-business-scraper) (MIT).
- **No anti-detection.** A consent wall, CAPTCHA or traffic block ends the scrape with `blocked: true`.
- Scraping Google Maps may conflict with Google's Terms of Service; keep the feature opt-in and low volume.

Deploy: `beam deploy --dockerfile Dockerfile.beam --name maps-business-worker --port 8000` (see `docs/BEAM_DEPLOY.md`).
