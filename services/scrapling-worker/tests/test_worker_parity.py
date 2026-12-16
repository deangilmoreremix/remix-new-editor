"""The worker is one codebase shared by two repositories. Every file here must match the committed manifest, which is identical in both repos
(`node scripts/worker-parity.mjs --compare <other repo>` checks that), so a change made in only one repo is caught by this test."""
import hashlib
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SKIP = {"__pycache__", ".pytest_cache", ".mypy_cache", ".ruff_cache", "node_modules", ".venv", ".git"}
MANIFEST = "PARITY_MANIFEST.json"


def _hashes() -> dict[str, str]:
    out: dict[str, str] = {}
    for p in sorted(ROOT.rglob("*")):
        rel = p.relative_to(ROOT)
        if not p.is_file() or p.name == MANIFEST or p.suffix == ".pyc" or any(part in SKIP for part in rel.parts):
            continue
        out[rel.as_posix()] = hashlib.sha256(p.read_bytes()).hexdigest()
    return out


def test_every_worker_file_matches_the_shared_manifest():
    want = json.loads((ROOT / MANIFEST).read_text())["files"]
    got = _hashes()
    different = sorted(f for f in set(want) | set(got) if want.get(f) != got.get(f))
    assert not different, f"worker files differ from the manifest shared with the other repo: {different}"


def test_the_manifest_covers_the_files_that_make_the_worker():
    files = json.loads((ROOT / MANIFEST).read_text())["files"]
    for must in ("app.py", "crawler.py", "business_extractor.py", "asset_intel.py", "schemas.py", "beam_app.py", "requirements.txt"):
        assert must in files, f"{must} is not covered by the parity manifest"
