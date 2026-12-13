# Shared discovery worker (Deep and Complete business discovery)

The personalization modal's Deep and Complete discovery, bulk campaigns and saved business profiles call **one** Scrapling worker on Beam. Both SmartVideo AI (this repository) and SmartVideo GO AI (OpenHiggsBolt) use that same deployment.

- **Where the worker's source lives:** OpenHiggsBolt, `services/scrapling-worker/`. This repository has no copy of it and does not deploy it.
- **How this app reaches it:** the server routes in `netlify/functions/_personalization/` (`discoveryBeamClient.ts`, the `discover-assets` routes) call it with the same server-to-server secret. Quick discovery does not use it.
- **Settings it needs (Netlify env, never in the browser):** the worker's URL and its shared secret, as named in OpenHiggsBolt's `docs/personalization/SCRAPLING_BEAM_DEPLOYMENT.md`.
- **Database tables:** saved business profiles, bulk campaigns and adaptive-tracking rows use tables whose migrations are kept in OpenHiggsBolt's `supabase/migrations/` (the `2026121000*` files). They are applied once to the shared project, not copied here.
- **Cost:** the software is free; running it is not. The worker starts on demand and scales to zero. Paid scraping providers are never called.
- **Status:** built, not yet verified end to end against the live worker from this repository.
