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


# Parts of the business profile a request can ask for. Empty = everything.
ALLOWED_PROFILE_SECTIONS = frozenset({
    "brand", "messaging", "products", "services", "locations", "videos", "offers", "testimonials", "ctas", "info", "contact",
})


class DiscoverAssetsRequest(BaseModel):
    website_url: HttpUrl
    depth: Literal["quick", "deep", "complete_profile"] = Field(default="quick", description="quick | deep | complete_profile")
    max_pages: int | None = Field(default=None, ge=1, le=50, description="Total pages to read. Omit it to use the depth's default (quick 8, deep 24, complete_profile 40). A number given is the whole budget, up to the depth's ceiling.")
    max_assets: int = Field(default=60, ge=1, le=500)
    categories: list[str] = Field(default_factory=list, description="Optional category filter: logo, product, service, team, storefront, office, brand, person, completed_work, branded_vehicle")
    cache_reuse: bool = Field(default=True, description="Reuse cached results when available")
    profile_sections: list[str] = Field(default_factory=list, description="Optional: only these parts of the business profile (empty = all)")
    include_assets: bool = Field(default=True, description="False when only profile facts were asked for (no images returned)")

    @field_validator("profile_sections")
    @classmethod
    def _known_sections(cls, v: list[str]) -> list[str]:
        bad = sorted(set(v) - ALLOWED_PROFILE_SECTIONS)
        if bad:
            raise ValueError(f"unknown profile sections: {', '.join(bad)}")
        return v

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
    # Detail from asset_intel.py (deterministic, from the URL, alt text, nearby text and declared size)
    subtype: Optional[str] = None  # e.g. logo: icon | horizontal | light_on_dark ...; product: packaging | lifestyle | detail ...
    width: Optional[int] = None
    height: Optional[int] = None
    aspect_ratio: Optional[float] = None
    orientation: Optional[str] = None  # landscape | portrait | square
    transparency_hint: Optional[str] = None  # likely | possible | unlikely (from file type and name, not pixels)
    reason: Optional[str] = None  # one readable line on why it was classified this way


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


class VideoItem(BaseModel):
    """A video a page itself publishes, as metadata only. `import_eligible` is true only for a plain https media file; whether the
    site's owner allows reuse is the customer's to confirm. Embedded (YouTube / Vimeo) and streaming videos are references."""
    video_id: str
    url: str
    kind: str  # direct | embed | reference
    provider: Optional[str] = None  # youtube | vimeo
    title: Optional[str] = None
    description: Optional[str] = None
    poster_url: Optional[str] = None
    duration_seconds: Optional[float] = None  # as the page publishes it (VideoObject duration); never measured here
    width: Optional[int] = None
    height: Optional[int] = None
    purpose: str = "other"  # product_demo | service_demo | promotional | facility | testimonial | other
    product: Optional[str] = None  # the one product this video is about, only when exactly one matches
    service: Optional[str] = None
    source_url: str
    method: str
    confidence: float
    import_eligible: bool = False
    note: Optional[str] = None


class ProductCatalogItem(BaseModel):
    name: str
    description: Optional[str] = None
    price: Optional[str] = None  # as shown, e.g. "USD 12.00"
    image_url: Optional[str] = None
    source_url: str
    confidence: float
    # Only what the page publishes; absent means "not published", never a guess.
    amount: Optional[str] = None  # the number alone, e.g. "12.00"
    currency: Optional[str] = None  # ISO code when the page gives one
    availability: Optional[str] = None  # in_stock | out_of_stock | preorder | limited
    category: Optional[str] = None
    variants: list[str] = Field(default_factory=list)
    item_url: Optional[str] = None  # the item's own page
    featured: Optional[bool] = None
    image_urls: list[str] = Field(default_factory=list)  # more photos of the same item
    features: list[str] = Field(default_factory=list)  # named properties the page lists as structured data
    video_urls: list[str] = Field(default_factory=list)  # videos published on the page about this one product (a demonstration), never guessed
    benefits: list[str] = Field(default_factory=list)  # the product page's own "Benefits" / "Why you'll love it" list, read only on a page about this one product
    purchase_url: Optional[str] = None  # where the page lets a shopper buy it (an offer's own address, or an add-to-cart / buy link on its page), never guessed
    method: Optional[str] = None  # how it was read when not from JSON-LD (e.g. embedded-data); absent for JSON-LD and page markup


class ServiceCatalogItem(BaseModel):
    name: str
    description: Optional[str] = None
    price: Optional[str] = None
    image_url: Optional[str] = None
    source_url: str
    confidence: float
    amount: Optional[str] = None
    currency: Optional[str] = None
    category: Optional[str] = None
    area_served: Optional[str] = None
    item_url: Optional[str] = None  # the service's own page
    image_urls: list[str] = Field(default_factory=list)
    features: list[str] = Field(default_factory=list)  # named properties the page lists as structured data
    benefits: list[str] = Field(default_factory=list)  # what the service states it delivers (serviceOutput), or its page's own "Benefits" list
    featured: Optional[bool] = None
    booking_url: Optional[str] = None  # where the page lets a customer book it (a reserve action, an offer address, or a booking link on its page), never guessed
    video_urls: list[str] = Field(default_factory=list)  # videos published on the page about this one service (a demonstration), never guessed


class Testimonial(BaseModel):
    text: str
    author: Optional[str] = None
    source_url: str
    confidence: float
    # Set only when the page marked it up as a Review with a rating; absent for plain quotes.
    rating: Optional[float] = None
    kind: Optional[str] = None  # "review" (structured Review markup) | "success_story" (a case-study block) | None (a quote found on the page)
    # When it was published, as the page wrote it (Review.datePublished). Never guessed.
    date: Optional[str] = None
    # What it is about, when the page says: a product or service name (Review.itemReviewed, or the item it was nested in),
    # or a success story's own heading. Used only to match a review to the product or service it is about.
    about: Optional[str] = None


class RatingSummary(BaseModel):
    """The average rating the site itself publishes (AggregateRating). Never computed here."""
    value: float
    count: Optional[int] = None
    best: Optional[float] = None
    source_url: str


class Offer(BaseModel):
    text: str
    valid_until: Optional[str] = None  # ISO date when the page states one; None = unknown
    season: Optional[str] = None  # a named season or holiday the offer text itself mentions (e.g. "black friday"); None = not stated
    # What the offer's own words state, kept as written; a part the text does not state is left empty.
    discount: Optional[str] = None  # "20% off", "$50 off", "free shipping"
    promo_code: Optional[str] = None
    conditions: Optional[str] = None  # "on orders over $50; new customers only"
    limited: Optional[bool] = None  # True only when the text itself says it is limited ("limited time", "while supplies last")
    source_url: str
    method: str  # json-ld | page-text
    confidence: float


class SellingPoint(BaseModel):
    text: str
    kind: str  # guarantee | credential | experience | ownership | award | specialty | service_area | reason | other
    source_url: str
    method: str  # page-text
    confidence: float


class FaqItem(BaseModel):
    question: str
    answer: str
    source_url: str
    method: str  # json-ld | page-markup
    confidence: float


class PublishedEvent(BaseModel):
    name: str
    start_date: Optional[str] = None  # as the page published it; None = not stated
    end_date: Optional[str] = None
    location: Optional[str] = None
    url: Optional[str] = None
    source_url: str
    method: str  # json-ld
    confidence: float


class CallToAction(BaseModel):
    url: str
    text: str
    intent: str  # booking | purchase | contact | quote | other
    detail: Optional[str] = None  # reservation | appointment | booking | shopping | quote | contact: the kind of link, from its own words
    source_url: str
    confidence: float
    method: Optional[str] = None  # anchor-text | booking-platform | cta-class (added in Phase 26; older rows have none)


class BrandProfile(BaseModel):
    primary_color: Optional[str] = None
    background_color: Optional[str] = None  # the colour the site's own CSS gives the page (body / html); greys and white included
    accent_color: Optional[str] = None
    secondary_color: Optional[str] = None  # a colour the CSS names secondary, else the next-most-used colour after the primary and accent
    palette: list[str] = Field(default_factory=list)
    typography: Optional[str] = None
    heading_font: Optional[str] = None
    body_font: Optional[str] = None
    # Only what the site's own CSS states for headings / body text; absent means the CSS did not say.
    heading_weight: Optional[int] = None
    body_weight: Optional[int] = None
    heading_style: Optional[str] = None  # normal | italic
    body_style: Optional[str] = None
    logo_variants: list[str] = Field(default_factory=list)
    slogan: Optional[str] = None
    tagline: Optional[str] = None  # a short line the site marks as its tagline (class or id "tagline" / "strapline"); a slogan comes from structured data
    headline: Optional[str] = None
    messaging: Optional[str] = None
    personality: Optional[str] = None
    tone_of_voice: Optional[str] = None
    source_url: str
    confidence: float


class HistoryFact(BaseModel):
    """A statement about the company's history the site itself makes (founded, established, "since 1998", "over 20 years")."""
    text: str
    year: Optional[int] = None  # the founding year when the statement gives one
    source_url: str
    method: str  # json-ld | page-text
    confidence: float


class PersonFact(BaseModel):
    """A person the business itself publishes (owner, founder, team member): name and role as the page words them, and their photo
    when the same card shows one. Never used on a video without the person's consent; the editor only ever lists them."""
    name: str
    role: Optional[str] = None
    image_url: Optional[str] = None
    source_url: str
    method: str  # json-ld | page-markup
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
    history: list[HistoryFact] = Field(default_factory=list)
    people: list[PersonFact] = Field(default_factory=list)
    products: list[ProductCatalogItem] = Field(default_factory=list)
    services: list[ServiceCatalogItem] = Field(default_factory=list)
    testimonials: list[Testimonial] = Field(default_factory=list)
    brand: Optional[BrandProfile] = None
    multi_location: bool = False
    locations: list[dict] = Field(default_factory=list)
    videos: list[str] = Field(default_factory=list)
    video_items: list[VideoItem] = Field(default_factory=list)  # `videos` with what each one is, where it can be used and which product or service it is about
    # Structured signals from a page's own schema.org data (structured_facts.py); empty when a page has none.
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
    # Phase 26 (site_signals.py). Every row carries source_url, method and confidence. Empty when the site publishes nothing.
    ratings: list[dict] = Field(default_factory=list)  # every rating/review the site itself publishes (JSON-LD / microdata), one row each
    team_members: list[dict] = Field(default_factory=list)  # name + role only, never personal contact data
    headlines: list[dict] = Field(default_factory=list)  # page h1 / hero text
    industry_hints: list[dict] = Field(default_factory=list)  # published schema.org @type / OpenGraph category, never guessed
    # Typed FAQs and events (business_extractor + site_signals merged by the crawler) and the site's published average rating.
    rating_summary: Optional[RatingSummary] = None
    faqs: list[FaqItem] = Field(default_factory=list)
    events: list[PublishedEvent] = Field(default_factory=list)
    extraction_method: str = "scrapling_static"
    extracted_at: str = Field(default_factory=lambda: datetime.utcnow().isoformat() + "Z")


class JobUsage(BaseModel):
    pages_crawled: int = 0
    bytes_fetched: int = 0  # response body bytes read over the network for this job (pages, sitemap, robots, css)
    duration_ms: int = 0
    pages_blocked: int = 0  # pages that were a challenge / block page and were skipped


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
    usage: Optional["JobUsage"] = None  # per-job metering (Phase 26); no billing logic
    blocked_reason: Optional[str] = None  # set when a real CAPTCHA / bot challenge / auth wall stopped the crawl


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
    usage: Optional[JobUsage] = None
    # True when this request is reading another request's crawl of the same site instead of starting its own.
    shared_crawl: bool = False
