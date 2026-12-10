# Partners page (separate Netlify site)

The affiliate/partners page is **not** part of smartvid.app. It is a standalone
Vite bundle (real landing sections + affiliate sections) deployed to the Netlify
site `smartvideo-launch-funnel` (id `31333549-2d90-4d44-a47b-1221da9f3a83`) at `/partners/`,
next to the static `/launch/*` sales pages. Do not add these pages to `public/` or `develop`.

## Source
- `partners.html`, `src/partners-entry.js`, `vite.partners.config.js`
- `src/partners-standalone/` (router and app stubs; links go to `https://smartvid.app`)
- `src/components/partners/` (page, sections, `partnersData.js`)
- Prices, coupon and close date come from `/launch/config.js` (`window.LAUNCH`).

## Rebuild and deploy
1. `npx vite build --config vite.partners.config.js` (output `dist-partners/`).
2. In the site folder: copy `dist-partners/assets/.` to `partners/assets/` and
   `dist-partners/partners.html` to `partners/index.html`. The folder also holds
   `launch/*`, `_redirects` (proxies media folders to smartvid.app) and `netlify.toml` (noindex).
3. Call the Netlify MCP `deploy-site` op for the site id, then run the returned
   `npx @netlify/mcp@latest ...` command from the site folder with
   `NODE_USE_ENV_PROXY=1 NODE_EXTRA_CA_CERTS=/root/.ccr/ca-bundle.crt`.

## Still needs owner data
Dates, prize amounts/tiers, commission and cookie terms, affiliate/checkout links
(all `#`), swipe copy, earnings disclaimer, support/refund/terms URLs, custom domain.
