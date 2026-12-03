"""Beam-hosted fallback for the business finder's optional Google Maps enrichment.

POST /scrape  (header x-api-key = MAPS_WORKER_SECRET)  ->  {ok, blocked, rows}
The Netlify route calls this only when the in-function browser path is blocked or unavailable.
"""
from __future__ import annotations

import hmac
import os

from fastapi import FastAPI, Header, HTTPException
from pydantic import BaseModel, Field

from scraper import scrape

app = FastAPI(title="maps-business-worker")


class ScrapeRequest(BaseModel):
    keyword: str = Field(min_length=1, max_length=120)
    location: str = Field(min_length=1, max_length=200)
    limit: int = Field(default=10, ge=1, le=15)


def _authorized(provided: str | None) -> bool:
    secret = os.environ.get("MAPS_WORKER_SECRET", "")
    return bool(secret) and bool(provided) and hmac.compare_digest(provided.encode(), secret.encode())


@app.get("/health")
async def health() -> dict[str, bool]:
    return {"ok": True}


@app.post("/scrape")
async def scrape_endpoint(req: ScrapeRequest, x_api_key: str | None = Header(default=None)) -> dict:
    if not os.environ.get("MAPS_WORKER_SECRET"):
        raise HTTPException(status_code=503, detail="worker not configured")
    if not _authorized(x_api_key):
        raise HTTPException(status_code=401, detail="unauthorized")
    return await scrape(req.keyword, req.location, req.limit)
