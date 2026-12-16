"""
Persistent crawl checkpoints for the Scrapling Beam worker.

Checkpoints are written to disk so a worker can be interrupted (scale-to-zero,
cancellation, failure) and resumed without re-downloading already-crawled pages.
"""

from __future__ import annotations

import json
import os
import time
from dataclasses import dataclass, field
from typing import Optional

from schemas import DiscoveredAsset, BusinessProfile


@dataclass
class CheckpointData:
    job_id: str
    website_url: str
    visited: set[str] = field(default_factory=set)
    fingerprints: set[str] = field(default_factory=set)
    assets: list[DiscoveredAsset] = field(default_factory=list)
    business_profile: Optional[BusinessProfile] = None
    pages_crawled: int = 0
    raw_candidates: int = 0
    created_at: float = field(default_factory=time.time)
    updated_at: float = field(default_factory=time.time)

    def to_dict(self) -> dict:
        return {
            "job_id": self.job_id,
            "website_url": self.website_url,
            "visited": sorted(self.visited),
            "fingerprints": sorted(self.fingerprints),
            "assets": [a.model_dump() for a in self.assets],
            "business_profile": self.business_profile.model_dump() if self.business_profile else None,
            "pages_crawled": self.pages_crawled,
            "raw_candidates": self.raw_candidates,
            "created_at": self.created_at,
            "updated_at": self.updated_at,
        }

    @classmethod
    def from_dict(cls, data: dict) -> "CheckpointData":
        return cls(
            job_id=data["job_id"],
            website_url=data["website_url"],
            visited=set(data.get("visited", [])),
            fingerprints=set(data.get("fingerprints", [])),
            assets=[DiscoveredAsset(**a) for a in data.get("assets", [])],
            business_profile=BusinessProfile(**data["business_profile"]) if data.get("business_profile") else None,
            pages_crawled=data.get("pages_crawled", 0),
            raw_candidates=data.get("raw_candidates", 0),
            created_at=data.get("created_at", time.time()),
            updated_at=data.get("updated_at", time.time()),
        )


class CheckpointStore:
    """File-based checkpoint store. One JSON file per job."""

    def __init__(self, directory: str = "/tmp/scrapling_checkpoints"):
        self.directory = directory
        os.makedirs(self.directory, exist_ok=True)

    def _path(self, job_id: str) -> str:
        return os.path.join(self.directory, f"{job_id}.json")

    def save(self, data: CheckpointData) -> None:
        data.updated_at = time.time()
        path = self._path(data.job_id)
        tmp = path + ".tmp"
        try:
            with open(tmp, "w", encoding="utf-8") as f:
                json.dump(data.to_dict(), f)
            os.replace(tmp, path)
        except Exception:
            # Checkpoint failure must not abort the crawl.
            pass

    def load(self, job_id: str) -> Optional[CheckpointData]:
        path = self._path(job_id)
        if not os.path.exists(path):
            return None
        try:
            with open(path, "r", encoding="utf-8") as f:
                return CheckpointData.from_dict(json.load(f))
        except Exception:
            return None

    def delete(self, job_id: str) -> None:
        path = self._path(job_id)
        try:
            if os.path.exists(path):
                os.remove(path)
        except Exception:
            pass

    def list(self) -> list[str]:
        try:
            return [f[:-5] for f in os.listdir(self.directory) if f.endswith(".json")]
        except Exception:
            return []
