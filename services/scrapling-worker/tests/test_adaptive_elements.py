"""Adaptive tracking per element: found again after a redesign only when it was remembered, never when a wrong thing sits there."""
import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

import adaptive_store as ad  # noqa: E402
from business_extractor import extract_business_profile  # noqa: E402

URL = "https://shop.example/"

# (name, before block, redesigned block, getter, expected)
CASES = {
    "phone": (
        '<div class="contact"><span class="phone">Call us: (555) 010-2000</span></div>',
        '<section class="reach"><div class="x9"><span class="t-1">Call us: (555) 010-2000</span></div></section>',
        lambda p: p.phone.value if p.phone else None, "Call us: (555) 010-2000"),
    "address": (
        '<div class="visit"><p class="address">12 Mill Road, Springfield 4000</p></div>',
        '<footer><div class="where"><p class="loc">12 Mill Road, Springfield 4000</p></div></footer>',
        lambda p: p.locations[0]["address"] if p.locations else None, "12 Mill Road, Springfield 4000"),
    "headline": (
        '<div class="hero"><h2 class="hero-title">Fresh tea, delivered weekly</h2></div>',
        '<main><div class="top"><h2>Fresh tea, delivered weekly</h2></div></main>',
        lambda p: p.brand.headline if p.brand else None, "Fresh tea, delivered weekly"),
    "logo": (
        '<header><a class="brand"><img class="logo" src="/img/logo.png" alt="Shop"></a></header>',
        '<nav><div class="mark"><a class="home"><img class="m" src="/img/logo.png" alt="Shop"></a></div></nav>',
        lambda p: (p.brand.logo_variants[0] if p.brand and p.brand.logo_variants else None), "https://shop.example/img/logo.png"),
    "offer": (
        '<div class="promo">20% off all loose leaf this week</div>',
        '<section><div class="blurb">20% off all loose leaf this week</div></section>',
        lambda p: p.offers[0].text if p.offers else None, "20% off all loose leaf this week"),
}


def page(body: str) -> str:
    return f"<html><head></head><body>{body}</body></html>"


def store(rows=None):
    return ad.SupabaseAdaptiveStorage(URL, rows)


@pytest.mark.parametrize("name", list(CASES))
def test_found_again_after_redesign_only_with_memory(name):
    before, after, get, expected = CASES[name]
    s = store()
    first = extract_business_profile({URL: page(before)}, URL, s)
    assert get(first) == expected, "the original page reads normally"
    assert f"{name}-el" in s.dirty_rows(), "and the element is remembered"
    again = extract_business_profile({URL: page(after)}, URL, store(s.dirty_rows()))
    assert get(again) == expected, "the redesigned page still finds it"
    assert get(extract_business_profile({URL: page(after)}, URL)) is None, "without memory the redesign hides it"


@pytest.mark.parametrize("name", list(CASES))
def test_nothing_wrong_is_accepted_when_the_thing_is_gone(name):
    before, _after, get, _expected = CASES[name]
    s = store()
    extract_business_profile({URL: page(before)}, URL, s)
    gone = page('<section class="visit"><div class="when"><h3>About us</h3><p>We love tea.</p></div></section>')
    assert get(extract_business_profile({URL: gone}, URL, store(s.dirty_rows()))) is None
