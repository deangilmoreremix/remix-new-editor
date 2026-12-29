"""Freesound is off unless FREESOUND_COMMERCIAL_ENABLED is set (docs/freesound-terms-finding.md).

Freesound's API terms allow the free API for non-commercial use only. These tests never touch
the network: urlopen is replaced and every call is recorded.
"""

from __future__ import annotations

import io
import json
from unittest import mock

import pytest

from tools.audio import freesound_music as fm
from tools.audio.freesound_music import FREESOUND_DISABLED_MESSAGE, FreesoundMusic
from tools.base_tool import ToolStatus


class _Resp(io.BytesIO):
    def __enter__(self):
        return self

    def __exit__(self, *a):
        return False


@pytest.fixture
def calls(monkeypatch):
    seen: list[str] = []

    def fake_urlopen(request, timeout=0):
        url = request.full_url if hasattr(request, "full_url") else str(request)
        seen.append(url)
        if "/search/text/" in url:
            return _Resp(json.dumps({"results": [{
                "id": 7, "name": "Drone", "duration": 40, "username": "alice",
                "previews": {"preview-hq-mp3": "https://cdn.freesound.org/p.mp3"},
                "tags": ["music"], "avg_rating": 4.5,
                "license": "http://creativecommons.org/licenses/by/4.0/",
            }]}).encode())
        return _Resp(b"mp3-bytes")

    monkeypatch.setattr(fm.urllib.request, "urlopen", fake_urlopen)
    monkeypatch.delenv("FREESOUND_COMMERCIAL_ENABLED", raising=False)
    monkeypatch.setenv("FREESOUND_API_KEY", "key")
    return seen


def test_default_is_off_and_makes_no_request(calls, tmp_path):
    tool = FreesoundMusic()
    assert tool.get_status() == ToolStatus.UNAVAILABLE
    result = tool.execute({"query": "ambient", "output_path": str(tmp_path / "x.mp3")})
    assert calls == []
    assert result.success is False
    assert result.error == FREESOUND_DISABLED_MESSAGE
    assert result.error.startswith("Freesound is disabled: no commercial agreement")
    assert not (tmp_path / "x.mp3").exists()


@pytest.mark.parametrize("value", ["", "0", "false", "no"])
def test_falsey_values_stay_off(calls, monkeypatch, value, tmp_path):
    monkeypatch.setenv("FREESOUND_COMMERCIAL_ENABLED", value)
    result = FreesoundMusic().execute({"query": "a", "output_path": str(tmp_path / "x.mp3")})
    assert calls == [] and result.success is False and result.error == FREESOUND_DISABLED_MESSAGE


def test_switch_without_key_still_reports_missing_key(calls, monkeypatch):
    monkeypatch.setenv("FREESOUND_COMMERCIAL_ENABLED", "1")
    monkeypatch.delenv("FREESOUND_API_KEY")
    tool = FreesoundMusic()
    assert tool.get_status() == ToolStatus.UNAVAILABLE
    result = tool.execute({"query": "a"})
    assert calls == [] and result.success is False and "FREESOUND_API_KEY not set" in result.error


def test_switch_on_restores_search_download_and_attribution(calls, monkeypatch, tmp_path):
    monkeypatch.setenv("FREESOUND_COMMERCIAL_ENABLED", "1")
    tool = FreesoundMusic()
    assert tool.get_status() == ToolStatus.AVAILABLE
    out = tmp_path / "x.mp3"
    result = tool.execute({"query": "ambient", "output_path": str(out)})
    assert result.success is True, result.error
    assert len(calls) == 2 and "freesound.org/apiv2/search/text/" in calls[0]
    assert out.read_bytes() == b"mp3-bytes"
    # Attribution and licence-link output are unchanged.
    assert result.data["freesound_url"] == "https://freesound.org/people/alice/sounds/7/"
    assert result.data["license"] == "Creative Commons (check individual sound license)"
    assert result.data["name"] == "Drone"
    assert result.data["license_url"] == "http://creativecommons.org/licenses/by/4.0/"
    assert "license" in calls[0]  # requested in `fields` so the credit can link the licence page
