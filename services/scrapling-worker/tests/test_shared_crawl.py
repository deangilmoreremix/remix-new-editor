"""The same site read the same way, while a crawl of it is still running, shares that crawl instead of starting another."""
import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

import app as worker  # noqa: E402

HEADERS = {"x-internal-service-token": "test-secret"}


@pytest.fixture(autouse=True)
def _env(monkeypatch):
    monkeypatch.setenv("BEAM_DISCOVERY_SECRET", "test-secret")
    monkeypatch.setattr(worker, "validate_url", lambda url: None)

    async def idle(job_id, website_url):
        return None

    monkeypatch.setattr(worker, "_run_crawl", idle)
    for d in (worker.JOBS, worker.CRAWLERS, worker.INFLIGHT, worker.ALIASES):
        d.clear()
    yield
    for d in (worker.JOBS, worker.CRAWLERS, worker.INFLIGHT, worker.ALIASES):
        d.clear()


def body(job_id, url="https://shop.example/", **extra):
    return {"website_url": url, "depth": "deep", "job_id": job_id, **extra}


def test_a_second_request_for_the_same_site_shares_the_running_crawl(monkeypatch):
    monkeypatch.setenv("SCRAPLING_MAX_CONCURRENT_JOBS", "1")
    with TestClient(worker.app) as client:
        assert client.post("/discover", json=body("one"), headers=HEADERS).json()["shared_crawl"] is False
        r = client.post("/discover", json=body("two", "https://www.SHOP.example/other-path"), headers=HEADERS)
        assert r.status_code == 200  # no slot used, so the cap of 1 does not refuse it
        assert r.json() == {**r.json(), "job_id": "two", "shared_crawl": True}
        assert list(worker.JOBS) == ["one"] and list(worker.CRAWLERS) == ["one"]


def test_status_through_the_shared_id_shows_the_real_progress_and_result():
    with TestClient(worker.app) as client:
        client.post("/discover", json=body("one"), headers=HEADERS)
        client.post("/discover", json=body("two"), headers=HEADERS)
        worker.JOBS["one"].update(status="running", progress=0.5, pages_completed=3)
        s = client.get("/discover/status", params={"job_id": "two"}, headers=HEADERS).json()
        assert (s["job_id"], s["status"], s["progress"], s["pages_completed"], s["shared_crawl"]) == ("two", "running", 0.5, 3, True)


def test_different_settings_or_another_site_start_their_own_crawl(monkeypatch):
    monkeypatch.setenv("SCRAPLING_MAX_CONCURRENT_JOBS", "10")
    with TestClient(worker.app) as client:
        client.post("/discover", json=body("one"), headers=HEADERS)
        assert client.post("/discover", json=body("two", max_pages=7), headers=HEADERS).json()["shared_crawl"] is False
        assert client.post("/discover", json=body("three", "https://other.example/"), headers=HEADERS).json()["shared_crawl"] is False
        assert client.post("/discover", json=body("four", categories=["logo"]), headers=HEADERS).json()["shared_crawl"] is False


def test_a_finished_or_cancelled_crawl_is_not_shared():
    with TestClient(worker.app) as client:
        client.post("/discover", json=body("one"), headers=HEADERS)
        worker.JOBS["one"]["status"] = "complete"
        assert client.post("/discover", json=body("two"), headers=HEADERS).json()["shared_crawl"] is False
        worker.JOBS["two"]["status"] = "cancelled"
        assert client.post("/discover", json=body("three"), headers=HEADERS).json()["shared_crawl"] is False


def test_cancelling_a_shared_request_does_not_stop_the_crawl_doing_the_work():
    with TestClient(worker.app) as client:
        client.post("/discover", json=body("one"), headers=HEADERS)
        client.post("/discover", json=body("two"), headers=HEADERS)
        r = client.post("/discover/cancel", json={"job_id": "two"}, headers=HEADERS)
        assert r.json() == {"ok": True, "job_id": "two", "shared_crawl": True}
        assert worker.JOBS["one"]["status"] == "pending"
        assert "two" not in worker.ALIASES
        # The one doing the work can still be cancelled.
        assert client.post("/discover/cancel", json={"job_id": "one"}, headers=HEADERS).json()["ok"] is True
        assert worker.JOBS["one"]["status"] == "cancelled"
