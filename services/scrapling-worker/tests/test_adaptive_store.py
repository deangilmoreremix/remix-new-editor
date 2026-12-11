"""Adaptive tracking: remembered hours block and product card survive a redesign; nothing wrong is accepted."""
import asyncio
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

import adaptive_store as ad  # noqa: E402
from business_extractor import extract_business_profile  # noqa: E402

URL = "https://shop.example/"

BEFORE = """<html><body><h1>Shop</h1>
<div class="store-hours"><h3>Opening hours</h3><p>Mon-Fri 9:00am-5:00pm</p></div>
</body></html>"""
# Redesign: class and id no longer say "hours", same block of content nested differently.
AFTER = """<html><body><h1>Shop</h1>
<section class="visit"><div class="when"><h3>Opening hours</h3><p>Mon-Fri 9:00am-5:00pm</p></div></section>
</body></html>"""
NO_HOURS_AFTER = """<html><body><h1>Shop</h1><section class="visit"><div class="when"><h3>About us</h3><p>We love tea.</p></div></section></body></html>"""

def store(rows=None):
    return ad.SupabaseAdaptiveStorage(URL, rows)


def test_hours_remembered_then_found_after_redesign():
    s = store()
    first = extract_business_profile({URL: BEFORE}, URL, s)
    assert first.opening_hours, "plain extraction still works"
    assert "hours-block" in s.dirty_rows()
    # a new crawl loads what was saved and meets the redesigned page
    s2 = store(s.dirty_rows())
    again = extract_business_profile({URL: AFTER}, URL, s2)
    assert [(h.day, h.open, h.close) for h in again.opening_hours] == [(d, "09:00", "17:00") for d in ("monday", "tuesday", "wednesday", "thursday", "friday")]


def test_without_the_store_a_redesign_finds_nothing_so_the_store_is_what_helps():
    assert extract_business_profile({URL: AFTER}, URL).opening_hours == []


def test_a_wrong_relocation_is_never_accepted():
    s = store()
    extract_business_profile({URL: BEFORE}, URL, s)
    s2 = store(s.dirty_rows())
    assert extract_business_profile({URL: NO_HOURS_AFTER}, URL, s2).opening_hours == []
    assert "hours-block" not in s2.dirty_rows(), "nothing is saved when no hours were found"


def test_store_keeps_at_most_a_few_elements_per_host():
    from scrapling.parser import Selector
    page = Selector("<html><body><p id='x'>hi</p></body></html>", url=URL)
    el = page.css("#x")[0]._root
    s = store()
    for i in range(30):
        s.save(el, f"id{i}")
    assert len(s.dirty_rows()) == ad.MAX_IDENTIFIERS_PER_HOST


def test_host_key_ignores_www_and_case():
    assert ad.host_key("https://WWW.Shop.Example/a") == "shop.example"
    assert ad.host_key("not a url") == ""


def test_load_and_flush_work_without_a_database(monkeypatch):
    monkeypatch.delenv("SUPABASE_URL", raising=False)
    s = asyncio.run(ad.load_store(URL))
    assert s.retrieve("hours-block") is None
    extract_business_profile({URL: BEFORE}, URL, s)
    ad.flush_store(s)  # must not raise with no database
    assert s.dirty_rows() == {}


def test_flush_sends_only_what_changed(monkeypatch):
    sent = []
    monkeypatch.setattr(ad, "_write_rows", lambda host, rows: sent.append((host, sorted(rows))))
    monkeypatch.setattr(ad, "_WRITER", type("W", (), {"submit": lambda self, fn, *a: fn(*a)})())
    s = store()
    extract_business_profile({URL: BEFORE}, URL, s)
    ad.flush_store(s)
    ad.flush_store(s)  # second flush has nothing new
    assert sent == [("shop.example", ["hours-block"])]


def test_read_rows_ignores_a_broken_database(monkeypatch):
    monkeypatch.setattr(ad, "_client", lambda: type("C", (), {"table": lambda self, n: (_ for _ in ()).throw(RuntimeError("down"))})())
    assert ad._read_rows("shop.example") == {}
