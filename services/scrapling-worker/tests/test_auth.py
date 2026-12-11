import os, sys
sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
from fastapi.testclient import TestClient  # noqa: E402
import app as worker  # noqa: E402


def test_endpoints_refuse_without_token_and_fail_closed_without_secret(monkeypatch):
    c = TestClient(worker.app)
    monkeypatch.delenv("BEAM_DISCOVERY_SECRET", raising=False)
    monkeypatch.delenv("INTERNAL_FUNCTION_SECRET", raising=False)
    assert c.get("/health").status_code == 200
    # No secret configured: even a "matching" empty token is refused.
    assert c.get("/discover/status", params={"job_id": "x"}, headers={"x-internal-service-token": ""}).status_code == 401
    monkeypatch.setenv("BEAM_DISCOVERY_SECRET", "s3cret")
    assert c.get("/discover/status", params={"job_id": "x"}).status_code == 401
    assert c.get("/discover/status", params={"job_id": "x"}, headers={"x-internal-service-token": "wrong"}).status_code == 401
    # Correct token passes auth (404 = unknown job, not 401).
    assert c.get("/discover/status", params={"job_id": "x"}, headers={"x-internal-service-token": "s3cret"}).status_code == 404
    assert c.post("/discover/cancel", json={"job_id": "x"}).status_code == 401
    assert c.post("/discover", json={"website_url": "https://a.example"}).status_code == 401
