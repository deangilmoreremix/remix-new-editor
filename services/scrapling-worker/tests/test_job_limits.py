"""A crawl past the time limit is stopped and keeps what it found; the usage counters and /usage report the work done."""
import asyncio
import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

import app as worker  # noqa: E402


class SlowCrawler:
    class config:  # noqa: N801
        max_pages = 8
        depth = "deep"
        max_assets = 10

    on_progress = None
    cancelled = False

    async def crawl(self, url, job_id=None):
        await asyncio.sleep(30)

    def cancel(self):
        self.cancelled = True


def test_max_job_seconds_reads_env_with_a_floor(monkeypatch):
    assert worker.max_job_seconds() == 300
    monkeypatch.setenv("SCRAPLING_MAX_JOB_SECONDS", "90")
    assert worker.max_job_seconds() == 90
    monkeypatch.setenv("SCRAPLING_MAX_JOB_SECONDS", "1")
    assert worker.max_job_seconds() == 5
    monkeypatch.setenv("SCRAPLING_MAX_JOB_SECONDS", "junk")
    assert worker.max_job_seconds() == 300


def test_timeout_stops_the_crawl_and_keeps_partial(monkeypatch):
    monkeypatch.setattr(worker, "max_job_seconds", lambda: 0.05)
    worker.JOBS.clear(); worker.CRAWLERS.clear()
    c = SlowCrawler()
    worker.CRAWLERS["j1"] = c
    worker.JOBS["j1"] = {"status": "pending"}
    before = dict(worker.USAGE)
    asyncio.run(worker._run_crawl("j1", "https://a.example/"))
    job = worker.JOBS["j1"]
    assert c.cancelled and job["status"] == "error" and "time limit" in job["error"] and job["partial_results"] is True
    assert worker.USAGE["jobs_timed_out"] == before["jobs_timed_out"] + 1
    assert worker.USAGE["jobs_finished"] == before["jobs_finished"] + 1
    assert "j1" not in worker.CRAWLERS


def test_a_timeout_before_the_first_progress_update_still_gives_a_valid_status(monkeypatch):
    """No partial result exists yet, so the stored result is built whole: the status reply must validate instead of failing with a 500."""
    monkeypatch.setenv("BEAM_DISCOVERY_SECRET", "s")
    monkeypatch.setattr(worker, "max_job_seconds", lambda: 0.05)
    worker.JOBS.clear(); worker.CRAWLERS.clear()
    worker.CRAWLERS["j2"] = SlowCrawler()
    worker.JOBS["j2"] = {"status": "pending"}  # no progress update ever stored a result
    asyncio.run(worker._run_crawl("j2", "https://a.example/"))
    r = TestClient(worker.app).get("/discover/status", params={"job_id": "j2"}, headers={"x-internal-service-token": "s"})
    assert r.status_code == 200
    body = r.json()
    assert body["status"] == "error" and "time limit" in body["error"]
    assert body["result"]["job_id"] == "j2" and body["result"]["depth"] == "deep" and body["result"]["status"] == "error"


def test_usage_endpoint_needs_the_token(monkeypatch):
    monkeypatch.setenv("BEAM_DISCOVERY_SECRET", "s")
    client = TestClient(worker.app)
    assert client.get("/usage").status_code == 401
    r = client.get("/usage", headers={"x-internal-service-token": "s"})
    assert r.status_code == 200 and {"jobs_started", "busy_seconds", "max_job_seconds"} <= set(r.json())
