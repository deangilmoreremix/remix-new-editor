import os, sys
sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
from robots import parse_robots, robots_from_response  # noqa: E402

BODY = """User-agent: *
Disallow: /admin
Disallow: /*.pdf$
Allow: /admin/public
Crawl-delay: 3
Sitemap: https://a.example/sitemap.xml

User-agent: OpenHiggsBoltBot
Disallow: /private
"""

def test_specific_agent_group_wins_over_star():
    r = parse_robots(BODY)
    assert r.is_allowed("/admin") is True      # star group ignored for our agent
    assert r.is_allowed("/private/x") is False

def test_star_group_longest_match_allow_wins_ties_wildcards_and_delay():
    r = parse_robots(BODY.split("User-agent: OpenHiggsBoltBot")[0])
    assert r.is_allowed("/admin") is False
    assert r.is_allowed("/admin/public/x") is True   # longer Allow beats Disallow
    assert r.is_allowed("/menu.pdf") is False and r.is_allowed("/menu.pdf.html") is True
    assert r.crawl_delay == 3.0 and r.sitemaps == ["https://a.example/sitemap.xml"]

def test_status_semantics_fail_closed():
    assert robots_from_response(404, "").is_allowed("/x") is True
    assert robots_from_response(503, "").is_allowed("/x") is False
    assert robots_from_response(None, "").is_allowed("/x") is False
    assert robots_from_response(403, "").is_allowed("/") is False
