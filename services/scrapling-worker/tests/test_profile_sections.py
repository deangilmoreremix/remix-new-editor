"""Asking for some parts of the profile returns only those parts (no network)."""
import asyncio
import os
import sys

import pytest
from pydantic import ValidationError

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
import crawler as crawler_mod  # noqa: E402
from business_extractor import restrict_profile  # noqa: E402
from crawler import CrawlConfig, ScraplingCrawler  # noqa: E402
from schemas import (BrandProfile, BusinessContact, BusinessProfile, CallToAction, DiscoverAssetsRequest, Offer,  # noqa: E402
                     ProductCatalogItem, Testimonial)

SRC = "https://a.example/"


def full() -> BusinessProfile:
    return BusinessProfile(
        name="Acme", category="Plumber", address="1 Main St", phone=BusinessContact(value="555", source_url=SRC, method="x", confidence=1),
        email=BusinessContact(value="a@b.c", source_url=SRC, method="x", confidence=1), social_profiles={"facebook": "https://fb.com/a"},
        products=[ProductCatalogItem(name="Tap", source_url=SRC, confidence=0.9)],
        offers=[Offer(text="20% off", source_url=SRC, method="x", confidence=0.5)],
        testimonials=[Testimonial(text="Great", author="Sam", source_url=SRC, confidence=0.9)],
        ctas=[CallToAction(url="https://a.example/book", text="Book", intent="booking", source_url=SRC, confidence=0.7)],
        videos=["https://www.youtube.com/embed/x"], locations=[{"address": "1 Main St"}],
        brand=BrandProfile(source_url=SRC, confidence=0.8, primary_color="#111", typography="Inter", logo_variants=["https://a.example/l.png"],
                           headline="Fast plumbing", slogan="We fix it", offers=["20% off"], cta_links=["https://a.example/book"]),
    )


def test_empty_selection_keeps_everything():
    p = full()
    assert restrict_profile(p, []) is p


def test_only_offers_drops_everything_else():
    out = restrict_profile(full(), ["offers"])
    assert [o.text for o in out.offers] == ["20% off"]
    assert out.phone is None and out.email is None and not out.products and not out.testimonials and out.brand is None and out.name is None


def test_contact_and_info_are_separate():
    out = restrict_profile(full(), ["contact"])
    assert out.phone.value == "555" and out.social_profiles and out.name is None and out.address is None
    out = restrict_profile(full(), ["info"])
    assert out.name == "Acme" and out.address == "1 Main St" and out.phone is None


def test_messaging_keeps_headline_but_not_colors_or_offers():
    out = restrict_profile(full(), ["messaging"])
    assert out.brand.headline == "Fast plumbing" and out.brand.slogan == "We fix it"
    assert out.brand.primary_color is None and out.brand.logo_variants == [] and out.brand.offers == [] and out.brand.cta_links == []


def test_brand_keeps_colors_and_logos_but_not_messaging():
    out = restrict_profile(full(), ["brand"])
    assert out.brand.primary_color == "#111" and out.brand.logo_variants and out.brand.headline is None and out.brand.slogan is None


def test_content_hash_is_recomputed():
    assert restrict_profile(full(), ["offers"]).content_hash != restrict_profile(full(), ["products"]).content_hash


def test_request_rejects_unknown_sections():
    with pytest.raises(ValidationError):
        DiscoverAssetsRequest(website_url="https://a.example/", profile_sections=["passwords"])
    ok = DiscoverAssetsRequest(website_url="https://a.example/", profile_sections=["offers", "info"], include_assets=False)
    assert ok.include_assets is False


def test_crawl_returns_only_requested_sections_and_no_assets(monkeypatch):
    html = '''<html><body><img src="https://a.example/h.jpg" width="900" height="500" alt="hero">
    <h2>Summer sale 20% off everything</h2><a href="/book">Book online</a>
    <script type="application/ld+json">{"@type":"Plumber","name":"Acme","telephone":"555-0100"}</script></body></html>'''
    monkeypatch.setattr(crawler_mod, "validate_url", lambda u: None)
    c = ScraplingCrawler(CrawlConfig(depth="deep", per_domain_delay_ms=0, checkpoint_dir="/tmp/_t_ckpt3", profile_sections=["offers"], include_assets=False))
    c._http_get = lambda url, max_bytes=None, html_only=False: (200, html) if url == SRC else (404, "")  # type: ignore[method-assign]
    c._is_allowed_by_robots = lambda url: True  # type: ignore[method-assign]
    out = asyncio.new_event_loop().run_until_complete(c.crawl(SRC))
    assert out.assets == [] and out.business_profile.phone is None and out.business_profile.name is None
    assert any("20%" in o.text for o in out.business_profile.offers)
