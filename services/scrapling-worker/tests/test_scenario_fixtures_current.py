"""The saved scenario fixtures are exactly what the crawler returns today, so a scenario test never rests on output the worker can no longer give."""
import json

import pytest

from scenario_sites import FIXTURES, SITES, crawl, scrub


@pytest.mark.parametrize("name", sorted(SITES))
def test_the_saved_fixture_matches_a_fresh_crawl(name):
    base, pages = SITES[name]
    saved = json.loads((FIXTURES / name).read_text())
    for a in saved["discovered_assets"]:
        a.pop("id")
    assert saved == json.loads(json.dumps(scrub(crawl(base, pages)), sort_keys=True)), f"{name} is stale: run python3 tests/scenario_sites.py"
