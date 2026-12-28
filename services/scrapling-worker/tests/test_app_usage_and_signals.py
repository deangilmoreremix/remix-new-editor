"""The status result carries usage and the Phase 26 profile fields, and older keys stay exactly where they were."""
import json
import os
import sys
import time

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
from fastapi.testclient import TestClient  # noqa: E402

import app as worker  # noqa: E402
import crawler as crawler_mod  # noqa: E402

HOME = """<html><head><title>Acme</title><meta property="og:type" content="business.business">
<script type="application/ld+json">%s</script></head><body><h1>Acme Plumbing</h1>
<a href="/book">Book a visit</a><details><summary>Do you charge a call-out fee?</summary><p>No.</p></details></body></html>""" % json.dumps({
    "@type": "Plumber", "name": "Acme", "aggregateRating": {"@type": "AggregateRating", "ratingValue": 4.8, "reviewCount": 90},
    "employee": [{"@type": "Person", "name": "Ada Lovelace", "jobTitle": "Head Plumber"}]})


def test_status_result_has_usage_and_new_profile_keys(monkeypatch):
    monkeypatch.setenv("BEAM_DISCOVERY_SECRET", "s")
    monkeypatch.setattr(crawler_mod, "validate_url", lambda u: u)
    monkeypatch.setattr(worker, "validate_url", lambda u: u)
    monkeypatch.setattr(crawler_mod.ScraplingCrawler, "_is_allowed_by_robots", lambda self, url: True)

    def fake_get(self, url, max_bytes=None, html_only=False):
        self._bytes_fetched += len(HOME) if url == "https://a.example/" else 0
        return (200, HOME) if url == "https://a.example/" else (404, "")
    monkeypatch.setattr(crawler_mod.ScraplingCrawler, "_http_get", fake_get)
    with TestClient(worker.app) as c:
        h = {"x-internal-service-token": "s"}
        r = c.post("/discover", headers=h, json={"website_url": "https://a.example/", "depth": "complete_profile", "job_id": "job_usage1"})
        assert r.status_code == 200
        for _ in range(100):
            st = c.get("/discover/status", params={"job_id": "job_usage1"}, headers=h).json()
            if st["status"] in ("complete", "error"):
                break
            time.sleep(0.05)
    assert st["status"] == "complete", st
    res = st["result"]
    assert res["usage"]["pages_crawled"] == 1 and res["usage"]["bytes_fetched"] == len(HOME) and res["usage"]["duration_ms"] >= 0
    assert st["usage"] == res["usage"]
    # Backward compatible: every pre-existing key is still present.
    for key in ("job_id", "status", "depth", "pages_crawled", "raw_candidates", "discovered_assets", "business_profile", "duration_ms", "cache_hit", "error"):
        assert key in res
    bp = res["business_profile"]
    for key in ("faqs", "ratings", "events", "team_members", "headlines", "industry_hints", "ctas"):
        assert key in bp
    assert bp["faqs"][0]["question"] == "Do you charge a call-out fee?" and bp["faqs"][0]["method"] == "details-summary"
    assert bp["ratings"][0]["rating_value"] == 4.8 and bp["team_members"][0]["name"] == "Ada Lovelace"
    assert bp["headlines"][0]["text"] == "Acme Plumbing" and {h["value"] for h in bp["industry_hints"]} >= {"Plumber", "business.business"}
    assert bp["ctas"][0]["text"] == "Book a visit" and bp["ctas"][0]["method"] == "anchor-text"
