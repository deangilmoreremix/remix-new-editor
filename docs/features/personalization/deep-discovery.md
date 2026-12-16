---
name: Deep Discovery and Complete Business Profile
area: personalization
status: beta
added: 2026-12-09
pr: deangilmoreremix/OpenHiggsBolt#318
route: Personalization > Advanced or Simple > Client > Website > Quick / Deep / Complete profile
code:
  - src/shared/personalization/PersonalizationModal.tsx
  - src/shared/personalization/DemoPersonalizeProvider.tsx
  - src/shared/personalization/beamProfileContent.ts
  - src/shared/personalization/discoveryContent.ts
  - src/shared/personalization/DiscoveryDepthControl.tsx
  - src/server/discoveryBeamClient.ts
  - src/server/discoveryBeamPoll.ts
  - app/api/personalization/discover-assets/status/route.ts
  - services/scrapling-worker/crawler.py
  - services/scrapling-worker/business_extractor.py
---

## What it does
Signed-in users can choose Quick (the existing engine, default), Deep (more pages) or Complete profile (deep plus business
facts) before Find Business Assets. Deep and Complete run on the Scrapling worker. Phone, email, socials, address, category and
a description fill the client form only where the user has not typed. Offers and calls to action are found but not auto-filled.
Discovery uses no AI credits; hosting is separate. Anonymous visitors keep the restricted demo and never see the selector.

For Deep and Complete a checklist of twelve content types narrows the search (Logos & branding, Product images, Service images, People & team, Locations & interiors, Website videos, Offers & promotions, Testimonials, Business information, Contact & social links, Headlines & messaging, Calls to action). Nothing chosen means everything. Choosing only facts (for example offers and hours) returns no images. The same checklist shows in Simple and Advanced mode.

In Advanced mode a **Pages to read** field sets the most pages a Deep or Complete crawl may read. The number you give is the whole page budget: it is not multiplied by the depth, so entering 2 reads at most 2 pages. It is kept within the depth's limit (24 for Deep, 40 for Complete), and leaving it empty uses the depth's default (Quick 8, Deep 24, Complete 40). It is a limit, not a promise: a small site has fewer pages.

When two requests start from the same page of the same site the same way (same address apart from `www`, letter case, a trailing slash or a `#fragment`; same port and scheme; same depth, page limit and categories) while a crawl of it is running, they share that crawl. A different starting page, port, scheme or `?query` is its own crawl, because the crawler reads the page it is given first. If the request that started it is cancelled while another still shares it, the crawl keeps running for the other one and stops when the last one cancels; the request that cancelled sees it as cancelled.

If the worker restarts mid-crawl (scale to zero or a redeploy), a crawl that has a saved checkpoint is started again from it. The restart keeps the scope the crawl was first asked for: the pages limit, categories, sections, and the paths you included or excluded. A request that was sharing another request's crawl is remembered too, so after a restart its status reads "interrupted" instead of "not found", and repeating it resumes the shared crawl's checkpoint.

While a deep crawl runs, the assets found so far appear in the review grid. If the worker restarts mid-crawl and a checkpoint exists, the job is posted again once or twice and resumes from the pages already read.

Related pages: [saved profiles](saved-business-profiles.md), [bulk campaigns](bulk-campaigns.md), [For this video](for-this-video.md), [landing page from a profile](landing-page-from-profile.md), [remembered page elements](adaptive-tracking.md).

## Where in the app
Advanced editing > Client > Website, above Find Business Assets. Cancel appears while a deep run is going.

## Depends on
`BEAM_DISCOVERY_URL`, `BEAM_DISCOVERY_SECRET` (server only). Without them, Deep falls back to the existing worker.

## How to test
`npx vitest run tests/beam-result-normalizer.vitest.test.ts src/shared/personalization/__tests__/beamProfileContent.test.ts`;
`cd services/scrapling-worker && python -m pytest tests`. Live Beam run: not yet verified. `cd services/scrapling-worker && python -m pytest tests` (two security tests need DNS and fail offline).

## Added later (built, not live-verified)
- **Reviews:** published customer reviews are kept with their rating and author. A rating the site itself publishes (average, count) is shown separately with its source. Nothing is averaged or invented.
- **Menus, vehicles and property listings:** restaurant menu items, vehicle inventory and real-estate listings found in the page's structured data become catalog items with only the price, image and availability the page states. A vehicle with no name is named from its stated year, make and model only when all three exist.
- **Job limits:** a crawl that runs past `SCRAPLING_MAX_JOB_SECONDS` (default 300) is stopped and keeps what it found. `GET /usage` (token-protected) reports jobs, pages and busy seconds since the worker started. It resets when the worker scales to zero, so the Beam dashboard stays the source of truth for cost.
- **Design ranking:** designs whose name or description matches the business's category or tone rank slightly higher, and the reason is shown. It is a keyword match, not a learned model.


## Sites that redirect between example.com and www.example.com
Links, sitemap entries and stylesheets on the other name count as the same site, so Deep and Complete discovery no longer stop at the homepage when a site publishes its links on the www (or bare) name. Redirects to a different domain are still not followed as the same site.

## Every request connects to the address that was checked
The worker looks a website's name up once per request, checks the answer is a public address, and connects to that very address (the real name is still sent as the Host header and for the TLS certificate check). A second lookup that returns a private address, as in a DNS rebinding attack, is never used. Each redirect hop is looked up and pinned on its own, and connections are not kept alive between hops. This covers the worker's own page, sitemap, stylesheet and robots.txt requests. Pages the worker has to open in a headless browser are guarded by the existing per-request check, which is a different mechanism and is not pinned the same way.

## Page text without the menus (main-content extraction)
The business description is now taken from the page's main content: paragraphs inside `main`, `article` or the page's content area, with navigation, headers, footers, sidebars, cookie and newsletter banners and link lists left out. A page that is only navigation gives no description instead of menu text. This is a small built-in step (`services/scrapling-worker/main_text.py`), not an added library. Status: built and unit-tested (`tests/test_main_text.py`); not run against the live worker.
