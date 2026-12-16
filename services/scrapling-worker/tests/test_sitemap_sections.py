import os, sys
sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
from crawler import CrawlConfig, ScraplingCrawler  # noqa: E402
from sitemap import parse_sitemap  # noqa: E402


def test_parse_sitemap_locs_and_filters_non_http():
    xml = "<urlset><url><loc>https://a.example/p?a=1&amp;b=2</loc></url><url><loc>javascript:x</loc></url><url><loc><![CDATA[https://a.example/s]]></loc></url></urlset>"
    assert parse_sitemap(xml) == ["https://a.example/p?a=1&b=2", "https://a.example/s"]


def test_section_include_exclude():
    c = ScraplingCrawler(CrawlConfig(include_sections=["/products", "/services"], exclude_sections=["/products/archive"]))
    assert c._section_allowed("https://a.example/products/faucet")
    assert not c._section_allowed("https://a.example/products/archive/old")
    assert not c._section_allowed("https://a.example/blog/post")
    assert c._section_allowed("https://a.example/")
