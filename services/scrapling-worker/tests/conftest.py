"""The result cache (result_cache.py) is off unless a test turns it on, so one test's finished crawl is never served to another's identical request."""
import pytest


@pytest.fixture(autouse=True)
def _result_cache_off_by_default(monkeypatch):
    import result_cache

    monkeypatch.setenv("SCRAPLING_RESULT_CACHE_TTL_SECONDS", "0")
    result_cache.clear()
    yield
    result_cache.clear()
