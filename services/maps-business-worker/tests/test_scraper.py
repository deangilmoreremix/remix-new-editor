import os
import sys

sys.path.insert(0, os.path.dirname(os.path.dirname(__file__)))

from scraper import build_search_url, detect_block, parse_coords  # noqa: E402


def test_build_search_url():
    assert build_search_url("Plumber", "Tampa, FL") == "https://www.google.com/maps/search/Plumber%20in%20Tampa%2C%20FL?hl=en&gl=us"


def test_detect_block():
    assert detect_block("https://consent.google.com/m", "")
    assert detect_block("https://www.google.com/sorry/index", "")
    assert detect_block("https://www.google.com/maps", "detected unusual traffic")
    assert not detect_block("https://www.google.com/maps/search/x", "Results")


def test_parse_coords():
    assert parse_coords("https://x/@27.95,-82.46,17z/data=!3d27.9501!4d-82.4602") == {"latitude": 27.9501, "longitude": -82.4602}
    assert parse_coords("https://x") is None
