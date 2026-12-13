# Scrapling Beam Discovery Worker

On-demand Python service for SmartVideo GO AI personalization discovery. Runs on
Beam Cloud (CPU-only, scales to zero). Integrates with the existing Next.js /
Netlify personalization APIs as an optional **Deep Discovery** provider.

## What it does

- Native website crawling using the **Scrapling** Python library (CoreEngine).
- Static HTTP fetching first; Playwright-based JS rendering only when a page
  looks like an empty JS shell.
- Sitemap traversal, link classification, request fingerprinting, response
  caching, persistent checkpoints, controlled retries, per-domain throttling,
  crawl cancellation, failed-task recovery.
- SSRF safeguards: private/loopback/link-local/metadata addresses are blocked;
  CAPTCHA / auth-wall / explicit-block detection stops the crawl. No proxy
  rotation, no fingerprint spoofing, no access-control bypass.
- CPU-only. No GPU.

## Layout

```
app.py            FastAPI entry point (Beam service)
schemas.py        Pydantic request/response models
security.py       SSRF safeguards
crawler.py        CoreEngine crawl loop, asset extraction, JS-shell escalation
checkpoints.py    File-based checkpoint store (resume / cancellation)
requirements.txt  Pinned dependencies
tests/            Unit tests
```

## Endpoints

| Method | Path | Description |
|--------|------|-------------|
| GET | `/health` | Health check |
| POST | `/discover` | Start a discovery job (returns job id) |
| GET | `/discover/status?job_id=...` | Poll job status |
| POST | `/discover/cancel` | Cancel a running job |

## Deployment on Beam

```bash
beam deploy \
  --dockerfile Dockerfile \
  --name smartvideo-personalization-discovery \
  --cpu 2 --memory 4Gi \
  --min-replicas 0 --max-replicas 3 \
  --keep-warm-seconds 10 \
  --secrets BEAM_DISCOVERY_SECRET=<shared-secret>
```

See `docs/personalization/SCRAPLING_BEAM_DEPLOYMENT.md` (created after
verification) for the full deployment runbook.

## Security

- All outbound requests pass through `security.py` (SSRF gate).
- `robots.txt` is respected; disallowed sites are reported, not circumvented.
- No credentials, API keys, or secrets are embedded in responses.
- Worker tokens are never exposed to the browser.

## Testing

```bash
pip install -r requirements.txt
pip install pytest pytest-asyncio httpx
pytest tests/
```

## Integration

The worker is called from the Next.js `/api/personalization/discover-assets`
route (and its Netlify mirror) when the client requests `depth: "deep"` or
`depth: "complete_profile"`. Quick discovery continues to use the existing
TypeScript engine unchanged.

## One crawl per site at a time
If a request arrives for a site (www ignored) that is already being read with the same settings (depth, page and asset limits, categories, sections), the worker does not start a second crawl. The new request gets its own job id, `shared_crawl: true`, and reads the running crawl's progress and result. It uses no concurrency slot and makes no extra requests to the site. Cancelling a shared request only detaches it; the crawl keeps running for the request that started it. A finished or cancelled crawl is never shared. This is in the worker code on the PR branch; the worker deployed today does not have it until it is redeployed.
