"""Main-content extraction: the description comes from the page's own paragraphs, never from navigation, cookie banners or footers."""
import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
from scrapling.parser import Selector  # noqa: E402

from business_extractor import extract_business_profile  # noqa: E402
from main_text import main_paragraphs  # noqa: E402

PAGE = """<html><body>
<div class="cookie-banner"><p>We use cookies to improve your experience on this website, by continuing you accept our cookie policy.</p></div>
<header><nav><ul><li><a href="/">Home</a></li><li><a href="/shop">Shop our whole furniture collection today</a></li></ul></nav></header>
<aside class="sidebar"><p>Subscribe to our newsletter for weekly furniture news and special offers delivered to your inbox.</p></aside>
<main>
  <h1>About Cedar Furniture</h1>
  <p>Cedar Furniture builds solid walnut and oak desks and shelves by hand in a small workshop in Austin, Texas, since 1987.</p>
  <p>Every piece is finished with a natural oil, delivered fully assembled, and backed by a ten year guarantee on the joinery.</p>
  <p>Short.</p>
</main>
<footer><p>© 2026 Cedar Furniture. All rights reserved. Read our privacy policy and terms of use before ordering anything.</p></footer>
</body></html>"""


def test_main_paragraphs_keep_the_pages_own_text_and_drop_boilerplate():
    got = main_paragraphs(Selector(PAGE, url="https://cedar.example/about"))
    assert len(got) == 2 and got[0].startswith("Cedar Furniture builds") and "ten year guarantee" in got[1]
    blob = " ".join(got)
    assert "cookies" not in blob and "newsletter" not in blob and "All rights reserved" not in blob and "Shop our whole" not in blob


def test_a_page_with_only_navigation_returns_nothing_instead_of_menu_text():
    nav_only = '<html><body><nav><p>Browse our whole furniture collection and find the perfect piece for your home or office today.</p></nav></body></html>'
    assert main_paragraphs(Selector(nav_only, url="https://x.example/")) == []


def test_link_lists_are_not_description_text():
    links = '<html><body><main><p><a href="/a">Walnut desks and oak shelves and every other piece of furniture</a> <a href="/b">that we make by hand in Austin</a></p></main></body></html>'
    assert main_paragraphs(Selector(links, url="https://x.example/")) == []


def test_the_business_profile_about_text_uses_the_main_content_not_the_cookie_banner():
    profile = extract_business_profile({"https://cedar.example/about": PAGE}, "https://cedar.example/about")
    assert profile.about_text and profile.about_text.startswith("Cedar Furniture builds")
    assert "cookies" not in profile.about_text and "newsletter" not in profile.about_text
