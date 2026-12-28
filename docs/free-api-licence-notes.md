# Free media APIs: licence and terms notes

What each free media source requires of us. Every statement is tagged **Observed** (seen in a real response during the work on 2026-12-16), **Recalled** (from memory of the provider's published terms, not re-read this session) or **Not verified**. Re-read the linked page before relying on a Recalled line.

## Freesound

**Status: not built, and the terms could not be read.** The session's network blocked `freesound.org` (HTTP 403 from the proxy for both `/help/tos_api/` and `/docs/api/`), so nothing below is quoted from the current terms.

| Question | Finding |
| --- | --- |
| API use in a commercial product permitted? | **Not verified.** Recalled: the API terms treat commercial use differently from non-commercial use and ask commercial users to contact Freesound first. This decides the whole question and has to be read at https://freesound.org/help/tos_api/ . |
| OAuth2 per user for downloads? | **Not verified.** Recalled: a plain API token gives search and low-quality previews; downloading the original file needs OAuth2 as the signed-in Freesound user. If so, every user of our product would need their own Freesound account. See https://freesound.org/docs/api/authentication.html . |
| Per-sound licences | Recalled: each sound carries its own Creative Commons licence (CC0, CC BY, CC BY-NC, and "Sampling+" on old sounds). Commercial-safe under our rule: CC0 and CC BY only. CC BY-NC is not usable. |
| Attribution | Recalled: CC BY needs the creator's name, a link and the licence. Not verified for the API terms themselves. |
| Rate limits | **Not verified.** Recalled figures should not be relied on. |

**Recommendation: do not build yet.** Re-run the fetch with `freesound.org` allowed, read the two pages, quote the commercial-use and download clauses here, then decide between "build" (token and previews only, CC0 and CC BY only) and "needs per-user OAuth".

## Wikimedia Commons

Integration: `src/lib/openMediaApi.js` (through `netlify/functions/wikimedia.js`) (MediaWiki Action API at `https://commons.wikimedia.org/w/api.php`).

- **Identifying header (Recalled).** Wikimedia's User-Agent policy (https://foundation.wikimedia.org/wiki/Policy:Wikimedia_Foundation_User-Agent_Policy) asks every client to identify itself with a descriptive User-Agent and contact information. Browsers cannot set User-Agent, so browser code sends `Api-User-Agent` instead. We send `SmartVideoStockBrowser/1.0 (https://smartvid.app)`. Add a contact address if Wikimedia ever asks for one.
- **Rate limits (Observed).** From this session's shared network address the API answered HTTP 429 (`x-envoy-ratelimited: true`, `retry-after: 36`, body pointing to https://www.mediawiki.org/wiki/Wikimedia_APIs/Rate_limits ) on every call, with and without the header. The client reports 429 plainly and never retries in a loop. Page size is capped at 20 and requests are made one at a time. Exact anonymous quotas are **Not verified**; read the rate-limits page.
- **Licences.** Commons mixes free and non-free files. We keep only public domain, CC0 and CC BY with an explicit version, and drop NC, ND, SA, fair use, non-free flags and anything without clear `LicenseShortName`, `LicenseUrl`, `Artist`, `Credit` or `UsageTerms` metadata. Anything not matching is dropped, not guessed.
- **Attribution.** CC BY needs the author, the licence and a link. Every item carries `license`, `photographer`, `creditText`, `attribution` and `sourceUrl` (the Commons file page). Public domain and CC0 need no credit, but we keep the same fields. Some files also have trademark or personality-rights restrictions that the licence does not remove; the `Restrictions` field is checked and files with other restrictions are dropped.

## Openverse

Integration: `src/lib/openMediaApi.js` (through `netlify/functions/openverse.js`) (`https://api.openverse.org/v1/images/`).

- **Rate limits (Observed).** Response headers on an anonymous request: `x-ratelimit-limit-anon_burst: 100/min` and `x-ratelimit-limit-anon_sustained: 1000/day`. This session's shared address had used up the daily allowance (`x-ratelimit-available-anon_sustained: 0`, HTTP 429, `retry-after: 41005`). Per-visitor browser traffic is not shared like this, but a busy page can still hit it.
- **Credentials (Recalled).** Registering for an API key raises the limits; anonymous use is allowed. We use anonymous calls, so nothing secret is in the browser.
- **User-Agent (Recalled).** Not required for anonymous calls as far as recalled; not verified.
- **Licences and attribution.** We request `license_type=commercial,modification` and `license=cc0,pdm,by`. Share-alike is excluded on purpose. Each item carries Openverse's own `attribution` string, licence, creator and landing page. CC BY work must be credited; CC0 and public domain need no credit.
