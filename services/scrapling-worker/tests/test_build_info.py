"""The worker says which build it is, so a deploy can be confirmed from outside. No secret, no user data."""
import os

from fastapi.testclient import TestClient

import app as worker


def test_health_reports_version_and_features():
    r = TestClient(worker.app).get("/health")
    assert r.status_code == 200
    body = r.json()
    assert body["version"] == worker.WORKER_VERSION
    for f in ("usage", "faqs", "events", "rating_summary", "concurrency_gate", "product_benefits", "history", "background_color", "offer_season", "item_videos", "people", "page_dedup", "gallery_subtypes", "offer_items", 'faq_markup', 'business_category', 'catalog_options', 'buy_book_links', 'asset_ranking', 'secondary_color', 'tagline', 'offer_terms', 'cta_detail', 'selling_reasons', 'meta_summary', 'filename_kinds', 'unanswered_questions'):
        assert f in body["features"]


def test_build_sha_comes_from_the_deploy(monkeypatch):
    monkeypatch.setenv("WORKER_BUILD_SHA", "a" * 40 + "ignored")
    assert worker.build_info()["build_sha"] == "a" * 40
    monkeypatch.delenv("WORKER_BUILD_SHA")
    assert worker.build_info()["build_sha"] is None


def test_health_has_no_secret(monkeypatch):
    monkeypatch.setenv("BEAM_DISCOVERY_SECRET", "s3cret-value")
    monkeypatch.setenv("SUPABASE_SERVICE_ROLE_KEY", "key-value")
    text = TestClient(worker.app).get("/health").text
    assert "s3cret-value" not in text and "key-value" not in text


def test_openapi_lists_the_current_routes():
    paths = TestClient(worker.app).get("/openapi.json").json()["paths"]
    for p in ("/health", "/usage", "/discover", "/discover/status", "/discover/cancel"):
        assert p in paths


def test_build_stamp_file_is_read_when_the_environment_has_none(tmp_path, monkeypatch):
    monkeypatch.delenv("WORKER_BUILD_SHA", raising=False)
    monkeypatch.setattr(worker, "_stamp", lambda: {"sha": "b" * 40, "at": "2026-12-10T00:00:00Z"})
    info = worker.build_info()
    assert info["build_sha"] == "b" * 40 and info["built_at"] == "2026-12-10T00:00:00Z"
