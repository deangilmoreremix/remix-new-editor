"""The worker's compute cap: refuses new crawls once the busy-time budget is used, reports usage without exposing a secret, and invents no price."""
import os
import sys
import time

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

import app as worker  # noqa: E402

HEADERS = {"x-internal-service-token": "test-secret"}
BODY = {"website_url": "https://a.example/", "depth": "deep"}


@pytest.fixture(autouse=True)
def _env(monkeypatch):
    monkeypatch.setenv("BEAM_DISCOVERY_SECRET", "test-secret")
    monkeypatch.delenv("SCRAPLING_BUSY_SECONDS_BUDGET", raising=False)
    monkeypatch.delenv("SCRAPLING_COST_PER_BUSY_SECOND", raising=False)
    monkeypatch.setattr(worker, "validate_url", lambda url: None)

    async def idle(job_id, website_url):
        return None

    monkeypatch.setattr(worker, "_run_crawl", idle)
    worker.JOBS.clear(); worker.CRAWLERS.clear()
    worker.USAGE["busy_seconds"] = 0.0
    yield
    worker.JOBS.clear(); worker.CRAWLERS.clear()
    worker.USAGE["busy_seconds"] = 0.0


def test_no_budget_means_no_cap_and_no_cost_figure():
    s = worker.budget_state()
    assert s["budget_seconds"] is None and s["budget_exhausted"] is False and "estimated_cost" not in s


def test_cost_appears_only_when_a_rate_is_configured(monkeypatch):
    worker.USAGE["busy_seconds"] = 100.0
    monkeypatch.setenv("SCRAPLING_COST_PER_BUSY_SECOND", "0.002")
    s = worker.budget_state()
    assert s["estimated_cost"] == 0.2
    assert "not a bill" in s["cost_basis"]


def test_running_jobs_count_toward_the_time_used():
    worker.JOBS["j1"] = {"status": "running", "created_at": time.time() - 40}
    worker.JOBS["j2"] = {"status": "complete", "created_at": time.time() - 500}  # finished: already in USAGE, not counted twice
    assert 39 <= worker.busy_seconds_now() <= 45


def test_new_crawls_are_refused_once_the_budget_is_used(monkeypatch):
    monkeypatch.setenv("SCRAPLING_BUSY_SECONDS_BUDGET", "60")
    worker.USAGE["busy_seconds"] = 60.0
    c = TestClient(worker.app)
    r = c.post("/discover", json=BODY, headers=HEADERS)
    assert r.status_code == 429 and r.headers.get("retry-after") == "300"
    assert "budget" in r.json()["detail"].lower()
    assert not worker.JOBS


def test_crawls_run_while_budget_remains_and_an_existing_job_is_still_answered(monkeypatch):
    monkeypatch.setenv("SCRAPLING_BUSY_SECONDS_BUDGET", "60")
    worker.USAGE["busy_seconds"] = 10.0
    c = TestClient(worker.app)
    first = c.post("/discover", json={**BODY, "job_id": "job_keep"}, headers=HEADERS)
    assert first.status_code == 200
    worker.USAGE["busy_seconds"] = 61.0
    again = c.post("/discover", json={**BODY, "job_id": "job_keep"}, headers=HEADERS)
    assert again.status_code == 200 and again.json()["job_id"] == "job_keep"


def test_usage_needs_the_token_and_reports_the_budget(monkeypatch):
    monkeypatch.setenv("SCRAPLING_BUSY_SECONDS_BUDGET", "120")
    c = TestClient(worker.app)
    assert c.get("/usage").status_code == 401
    u = c.get("/usage", headers=HEADERS).json()
    assert u["budget_seconds"] == 120.0 and u["budget_remaining_seconds"] == 120.0 and u["budget_exhausted"] is False


def test_the_build_info_lists_the_budget_feature():
    c = TestClient(worker.app)
    assert "compute_budget" in c.get("/health").json()["features"]
