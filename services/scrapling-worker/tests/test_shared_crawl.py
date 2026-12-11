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
    for d in (worker.JOBS, worker.CRAWLERS, worker.INFLIGHT, worker.ALIASES, worker.DETACHED):
        d.clear()
    yield
    for d in (worker.JOBS, worker.CRAWLERS, worker.INFLIGHT, worker.ALIASES, worker.DETACHED):
        d.clear()


def body(job_id, url="https://shop.example/", **extra):
    return {"website_url": url, "depth": "deep", "job_id": job_id, **extra}


def test_a_second_request_for_the_same_site_shares_the_running_crawl(monkeypatch):
    monkeypatch.setenv("SCRAPLING_MAX_CONCURRENT_JOBS", "1")
    with TestClient(worker.app) as client:
        assert client.post("/discover", json=body("one"), headers=HEADERS).json()["shared_crawl"] is False
        r = client.post("/discover", json=body("two", "https://www.SHOP.example"), headers=HEADERS)
        assert r.status_code == 200  # no slot used, so the cap of 1 does not refuse it
        assert r.json() == {**r.json(), "job_id": "two", "shared_crawl": True}
        assert list(worker.JOBS) == ["one"] and list(worker.CRAWLERS) == ["one"]


def test_a_different_starting_page_port_scheme_or_query_is_its_own_crawl(monkeypatch):
    monkeypatch.setenv("SCRAPLING_MAX_CONCURRENT_JOBS", "10")
    with TestClient(worker.app) as client:
        assert client.post("/discover", json=body("one", "https://shop.example/branch-a"), headers=HEADERS).json()["shared_crawl"] is False
        # Same page written another way (www, case, trailing slash, fragment, explicit default port) is the same crawl.
        same = client.post("/discover", json=body("two", "https://www.SHOP.example:443/branch-a/#top"), headers=HEADERS).json()
        assert same["shared_crawl"] is True
        for i, url in enumerate(["https://shop.example/branch-b", "https://shop.example:8443/branch-a", "http://shop.example/branch-a", "https://shop.example/branch-a?store=2"]):
            assert client.post("/discover", json=body(f"d{i}", url), headers=HEADERS).json()["shared_crawl"] is False, url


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


def test_cancelling_the_request_that_started_a_shared_crawl_keeps_it_running_for_the_others():
    with TestClient(worker.app) as client:
        client.post("/discover", json=body("one"), headers=HEADERS)
        client.post("/discover", json=body("two"), headers=HEADERS)
        r = client.post("/discover/cancel", json={"job_id": "one"}, headers=HEADERS)
        assert r.json() == {"ok": True, "job_id": "one", "kept_running_for_others": True}
        # The crawl was not stopped, and the other request still sees it running.
        assert worker.JOBS["one"]["status"] == "pending"
        assert client.get("/discover/status", params={"job_id": "two"}, headers=HEADERS).json()["status"] == "pending"
        # The one who cancelled sees it as cancelled.
        assert client.get("/discover/status", params={"job_id": "one"}, headers=HEADERS).json()["status"] == "cancelled"
        # Once the last request still using it cancels too, the crawl stops.
        client.post("/discover/cancel", json={"job_id": "two"}, headers=HEADERS)
        assert worker.JOBS["one"]["status"] == "cancelled"
        assert "one" not in worker.DETACHED


def test_a_page_limit_the_caller_gives_is_the_whole_budget_and_depth_only_sets_the_default():
    from schemas import DiscoverAssetsRequest

    def req(depth, pages=None):
        return DiscoverAssetsRequest(website_url="https://shop.example/", depth=depth, **({} if pages is None else {"max_pages": pages}))

    assert worker.effective_max_pages(req("quick")) == 8
    assert worker.effective_max_pages(req("deep")) == 24
    assert worker.effective_max_pages(req("complete_profile")) == 40
    # A limit given is not multiplied by the depth.
    assert worker.effective_max_pages(req("deep", 2)) == 2
    assert worker.effective_max_pages(req("complete_profile", 3)) == 3
    # It cannot go past the depth's ceiling.
    assert worker.effective_max_pages(req("deep", 50)) == 24
    assert worker.effective_max_pages(req("complete_profile", 50)) == 40
    # The same site with a different page limit is not the same crawl.
    with TestClient(worker.app) as client:
        client.post("/discover", json=body("one", max_pages=2), headers=HEADERS)
        assert client.post("/discover", json=body("two", max_pages=3), headers=HEADERS).json()["shared_crawl"] is False
        assert client.post("/discover", json=body("three", max_pages=2), headers=HEADERS).json()["shared_crawl"] is True
        assert worker.CRAWLERS["one"].config.max_pages == 2


def test_a_request_that_shared_a_crawl_is_remembered_so_it_can_recover_after_a_restart(monkeypatch):
    saved = {}
    monkeypatch.setattr(worker.durable_checkpoint, "save_checkpoint", lambda job_id, data: saved.__setitem__(job_id, data))
    with TestClient(worker.app) as client:
        client.post("/discover", json=body("one"), headers=HEADERS)
        client.post("/discover", json=body("two"), headers=HEADERS)
    assert saved["two"]["alias_of"] == "one"


def test_after_a_restart_the_shared_request_is_interrupted_not_missing_and_resumes_the_owners_checkpoint(monkeypatch):
    records = {"two": {"alias_of": "one", "website_url": "https://shop.example/"}, "one": {"pages_crawled": 5}}
    monkeypatch.setattr(worker.durable_checkpoint, "load_checkpoint", lambda job_id: records.get(job_id))
    monkeypatch.setattr(worker.durable_checkpoint, "save_checkpoint", lambda job_id, data: None)
    with TestClient(worker.app) as client:
        s = client.get("/discover/status", params={"job_id": "two"}, headers=HEADERS)
        assert s.status_code == 200
        assert s.json()["status"] == "interrupted" and s.json()["checkpoint_available"] is True and s.json()["pages_completed"] == 5
        # Posting it again starts a crawl that resumes the owner's checkpoint.
        client.post("/discover", json=body("two"), headers=HEADERS)
        assert worker.CRAWLERS["two"].config.job_id == "one"
        # A request with no alias record keeps its own checkpoint key.
        client.post("/discover", json=body("plain", "https://other.example/"), headers=HEADERS)
        assert worker.CRAWLERS["plain"].config.job_id == "plain"


def test_concurrent_requests_cannot_exceed_the_cap_or_duplicate_a_crawl(monkeypatch):
    """The checkpoint lookup used to sit between the checks and the registration, so simultaneous requests all passed."""
    import asyncio
    import app as worker
    import durable_checkpoint
    from schemas import DiscoverAssetsRequest

    async def slow_lookup(_fn, *args):
        await asyncio.sleep(0.05)
        return None

    monkeypatch.setattr(worker.asyncio, "to_thread", slow_lookup)
    monkeypatch.setattr(worker, "max_concurrent_jobs", lambda: 1)
    started = []

    async def fake_run(job_id, url):
        started.append(job_id)
        await asyncio.sleep(0.2)

    monkeypatch.setattr(worker, "_run_crawl", fake_run)
    monkeypatch.setattr(durable_checkpoint, "save_checkpoint", lambda *a, **k: None)
    for store in (worker.JOBS, worker.CRAWLERS, worker.INFLIGHT, worker.ALIASES):
        store.clear()

    async def go():
        reqs = [DiscoverAssetsRequest(website_url="https://example.com/", job_id=f"j{i}") for i in range(4)]
        out = await asyncio.gather(*[worker.discover(r) for r in reqs], return_exceptions=True)
        await asyncio.sleep(0.3)
        return out

    out = asyncio.run(go())
    assert len(started) == 1, f"expected one crawl, got {started}"
    shared = [o for o in out if not isinstance(o, Exception) and getattr(o, "shared_crawl", False)]
    assert len(shared) == 3
