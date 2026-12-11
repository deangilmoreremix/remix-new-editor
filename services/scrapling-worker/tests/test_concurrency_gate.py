"""The worker refuses new crawls past its concurrency cap, and a finished or idempotent job never counts against it."""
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

    async def idle(job_id, website_url):  # never runs a real crawl
        return None

    monkeypatch.setattr(worker, "_run_crawl", idle)
    worker.JOBS.clear()
    worker.CRAWLERS.clear()
    worker.INFLIGHT.clear()
    worker.ALIASES.clear()
    yield
    worker.JOBS.clear()
    worker.CRAWLERS.clear()
    worker.INFLIGHT.clear()
    worker.ALIASES.clear()


def body(job_id=None):
    # One site per job id, so these are separate crawls (the same site read the same way is shared; see test_shared_crawl.py).
    b = {"website_url": f"https://{(job_id or 'a').replace('_', '-')}.example/", "depth": "deep"}
    if job_id:
        b["job_id"] = job_id
    return b


def test_cap_defaults_to_three_and_reads_the_environment(monkeypatch):
    assert worker.max_concurrent_jobs() == 3
    monkeypatch.setenv("SCRAPLING_MAX_CONCURRENT_JOBS", "5")
    assert worker.max_concurrent_jobs() == 5
    monkeypatch.setenv("SCRAPLING_MAX_CONCURRENT_JOBS", "nonsense")
    assert worker.max_concurrent_jobs() == 3
    monkeypatch.setenv("SCRAPLING_MAX_CONCURRENT_JOBS", "0")
    assert worker.max_concurrent_jobs() == 1


def test_a_fourth_job_is_refused_with_retry_after(monkeypatch):
    monkeypatch.setenv("SCRAPLING_MAX_CONCURRENT_JOBS", "3")
    with TestClient(worker.app) as client:
        for i in range(3):
            assert client.post("/discover", json=body(f"job_{i}"), headers=HEADERS).status_code == 200
        r = client.post("/discover", json=body("job_3"), headers=HEADERS)
        assert r.status_code == 503
        assert r.headers["retry-after"] == str(worker.RETRY_AFTER_SECONDS)
        assert "job_3" not in worker.JOBS


def test_a_finished_job_frees_its_slot(monkeypatch):
    monkeypatch.setenv("SCRAPLING_MAX_CONCURRENT_JOBS", "1")
    with TestClient(worker.app) as client:
        assert client.post("/discover", json=body("a"), headers=HEADERS).status_code == 200
        assert client.post("/discover", json=body("b"), headers=HEADERS).status_code == 503
        worker.JOBS["a"]["status"] = "complete"
        assert client.post("/discover", json=body("b"), headers=HEADERS).status_code == 200


def test_posting_an_existing_job_id_is_idempotent_even_when_full(monkeypatch):
    monkeypatch.setenv("SCRAPLING_MAX_CONCURRENT_JOBS", "1")
    with TestClient(worker.app) as client:
        assert client.post("/discover", json=body("a"), headers=HEADERS).status_code == 200
        again = client.post("/discover", json=body("a"), headers=HEADERS)
        assert again.status_code == 200
        assert again.json()["job_id"] == "a"


def test_health_reports_load(monkeypatch):
    monkeypatch.setenv("SCRAPLING_MAX_CONCURRENT_JOBS", "2")
    with TestClient(worker.app) as client:
        client.post("/discover", json=body("a"), headers=HEADERS)
        h = client.get("/health").json()
        assert h["active_jobs"] == 1
        assert h["max_concurrent_jobs"] == 2
