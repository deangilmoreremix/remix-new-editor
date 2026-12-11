"""
Request/response schemas for the Scrapling-powered Beam discovery worker.
All fields carry provenance: source URL, extraction method, timestamp.
"""

from datetime import datetime
from typing import Any, Literal, Optional
from uuid import uuid4

from pydantic import BaseModel, Field, HttpUrl, field_validator


# ── Discovery request ────────────────────────────────────────────────────────

class DiscoveryDepth(str):
    QUICK = "quick"
    DEEP = "deep"
    COMPLETE_PROFILE = "complete_profile"


ALLOWED_CATEGORIES = frozenset({"logo", "product", "service", "team", "storefront", "office", "brand", "person", "completed_work", "branded_vehicle"})


class DiscoverAssetsRequest(BaseModel):
    website_url: HttpUrl
    depth: Literal["quick", "deep", "complete_profile"] = Field(default="quick", description="quick | deep | complete_profile")
    max_pages: int = Field(default=8, ge=1, le=50)
    max_assets: int = Field(default=60, ge=1, le=500)
    categories: list[str] = Field(default_factory=list, description="Optional category filter: logo, product, service, team, storefront, office, brand, person, completed_work, branded_vehicle")
    cache_reuse: bool = Field(default=True, description="Reuse cached results when available")

    @field_validator("categories")
    @classmethod
    def _known_categories(cls, v: list[str]) -> list[str]:
        bad = sorted(set(v) - ALLOWED_CATEGORIES)
        if bad:
            raise ValueError(f"unknown categories: {', '.join(bad)}")
        return v
    job_id: Optional[str] = Field(default=None, description="Server-issued job id (idempotency key)")
    include_sections: list[str] = Field(default_factory=list, max_length=10, description="Only crawl paths containing one of these fragments")
    exclude_sections: list[str] = Field(default_factory=list, max_length=10, description="Skip paths containing one of these fragments")


# ── Asset ────────────────────────────────────────────────────────────────────

class DiscoveredAsset(BaseModel):
    id: str = Field(default_factory=lambda: f"disc_{uuid4().hex[:12]}")
    source_url: str
    preview_url: str
    category: str  # logo | product | service | team | storefront | office | brand | person | completed_work | branded_vehicle | irrelevant
    confidence: Optional[float] = None
    quality_score: Optional[float] = None
    relevance_score: Optional[float] = None
    source_page: Optional[str] = None
    alt_text: Optional[str] = None
    context_text: Optional[str] = None
    extraction_method: str = "scrapling_static"
    extracted_at: str = Field(default_factory=lambda: datetime.utcnow().isoformat() + "Z")
    business_id: Optional[str] = None
    location_id: Optional[str] = None
    related_name: Optional[str] = None  # product / service / person this image belongs to, when the page says so
    related_kind: Optional[str] = None  # product | service | team


# ── Business information ─────────────────────────────────────────────────────

class BusinessContact(BaseModel):
    value: str
    source_url: str
    method: str  # mailto | tel | json-ld | microdata | page-text | obfuscated-decoded
    confidence: float


class BusinessHours(BaseModel):
    day: str  # monday | tuesday | ...
    open: Optional[str] = None
    close: Optional[str] = None
    source_url: str
    confidence: float


class ProductCatalogItem(BaseModel):
    name: str
    description: Optional[str] = None
    price: Optional[str] = None
    image_url: Optional[str] = None
    source_url: str
    confidence: float


class ServiceCatalogItem(BaseModel):
    name: str
    description: Optional[str] = None
    price: Optional[str] = None
    image_url: Optional[str] = None
    source_url: str
    confidence: float


class Testimonial(BaseModel):
    text: str
    author: Optional[str] = None
    source_url: str
    confidence: float


class Offer(BaseModel):
    text: str
    valid_until: Optional[str] = None  # ISO date when the page states one; None = unknown
    source_url: str
    method: str  # json-ld | page-text
    confidence: float


class SellingPoint(BaseModel):
    text: str
    kind: str  # guarantee | credential | experience | ownership | award | other
    source_url: str
    method: str  # page-text
    confidence: float


class CallToAction(BaseModel):
    url: str
    text: str
    intent: str  # booking | purchase | contact | quote | other
    source_url: str
    confidence: float


class BrandProfile(BaseModel):
    primary_color: Optional[str] = None
    accent_color: Optional[str] = None
    palette: list[str] = Field(default_factory=list)
    typography: Optional[str] = None
    logo_variants: list[str] = Field(default_factory=list)
    slogan: Optional[str] = None
    headline: Optional[str] = None
    messaging: Optional[str] = None
    personality: Optional[str] = None
    tone_of_voice: Optional[str] = None
    differentiators: list[str] = Field(default_factory=list)
    selling_points: list[str] = Field(default_factory=list)
    offers: list[str] = Field(default_factory=list)
    cta_links: list[str] = Field(default_factory=list)
    booking_links: list[str] = Field(default_factory=list)
    source_url: str
    confidence: float


class BusinessProfile(BaseModel):
    name: Optional[str] = None
    category: Optional[str] = None
    address: Optional[str] = None
    city: Optional[str] = None
    phone: Optional[BusinessContact] = None
    email: Optional[BusinessContact] = None
    website: Optional[str] = None
    social_profiles: dict[str, str] = Field(default_factory=dict)
    opening_hours: list[BusinessHours] = Field(default_factory=list)
    products: list[ProductCatalogItem] = Field(default_factory=list)
    services: list[ServiceCatalogItem] = Field(default_factory=list)
    testimonials: list[Testimonial] = Field(default_factory=list)
    brand: Optional[BrandProfile] = None
    multi_location: bool = False
    locations: list[dict] = Field(default_factory=list)
    videos: list[str] = Field(default_factory=list)
    # Structured signals from a page's own schema.org data (structured_facts.py); empty when a page has none.
    faqs: list[dict] = Field(default_factory=list)
    jobs: list[dict] = Field(default_factory=list)
    menu_items: list[dict] = Field(default_factory=list)
    listings: list[dict] = Field(default_factory=list)
    credentials: list[dict] = Field(default_factory=list)
    offers: list[Offer] = Field(default_factory=list)
    selling_points: list[SellingPoint] = Field(default_factory=list)
    about_text: Optional[str] = None
    about_source_url: Optional[str] = None
    content_hash: Optional[str] = None  # fingerprint of extracted facts, for change detection
    ctas: list[CallToAction] = Field(default_factory=list)
    extraction_method: str = "scrapling_static"
    extracted_at: str = Field(default_factory=lambda: datetime.utcnow().isoformat() + "Z")


# ── Discovery response ───────────────────────────────────────────────────────

class DiscoveryResponse(BaseModel):
    job_id: str
    status: str  # pending | running | complete | error
    depth: str
    provider_used: str = "scrapling_beam"
    provider_attempted: str = "scrapling_beam"
    pages_crawled: int = 0
    raw_candidates: int = 0
    discovered_assets: list[DiscoveredAsset] = Field(default_factory=list)
    business_profile: Optional[BusinessProfile] = None
    duration_ms: int = 0
    cache_hit: bool = False
    compute_estimate_cents: Optional[float] = None
    error: Optional[str] = None


# ── Job status ───────────────────────────────────────────────────────────────

class JobStatusResponse(BaseModel):
    job_id: str
    status: str
    progress: Optional[float] = None
    pages_discovered: int = 0
    pages_completed: int = 0
    partial_results: bool = False
    checkpoint_available: bool = False
    result: Optional[DiscoveryResponse] = None
    error: Optional[str] = None
