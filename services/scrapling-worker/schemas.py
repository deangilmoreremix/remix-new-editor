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
    basis: Optional[str] = None  # extracted | inferred: read as published vs. decided by a rule (provenance.py); the source address is source_url


# ── Business information ─────────────────────────────────────────────────────

class BusinessContact(BaseModel):
    value: str
    source_url: str
    method: str  # mailto | tel | json-ld | microdata | page-text | obfuscated-decoded
    confidence: float
    basis: Optional[str] = None  # extracted | inferred: read as published vs. decided by a rule (provenance.py); the source address is source_url


class BusinessHours(BaseModel):
    day: str  # monday | tuesday | ...
    open: Optional[str] = None
    close: Optional[str] = None
    source_url: str
    confidence: float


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
    basis: Optional[str] = None  # extracted | inferred: read as published vs. decided by a rule (provenance.py); the source address is source_url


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
    basis: Optional[str] = None  # extracted | inferred: read as published vs. decided by a rule (provenance.py); the source address is source_url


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
    # Added for Task 04 (VP-011). All as the page published them; absent when it did not. Older readers ignore unknown fields.
    author_role: Optional[str] = None  # job title next to the author's name
    author_company: Optional[str] = None  # business the author works for
    author_image: Optional[str] = None  # the author's photo address, as published
    best_rating: Optional[float] = None  # Review.reviewRating.bestRating
    published_by: Optional[str] = None  # "third_party" when the quote comes from a review platform's widget or page; None = the site's own
    source_name: Optional[str] = None  # the platform / publisher named by the markup ("Google", "Trustpilot" ...)
    platform: Optional[str] = None  # google | yelp | trustpilot | facebook | tripadvisor | ... when recognised
    basis: Optional[str] = None  # extracted | inferred: read as published vs. decided by a rule (provenance.py); the source address is source_url


class RatingSummary(BaseModel):
    """The average rating the site itself publishes (AggregateRating). Never computed here."""
    value: float
    count: Optional[int] = None
    best: Optional[float] = None
    source_url: str
    method: str = "json-ld"  # json-ld | microdata | page-text (a visible sentence that labels itself a rating)


class Offer(BaseModel):
    text: str
    valid_until: Optional[str] = None  # ISO date when the page states one; None = unknown
    season: Optional[str] = None  # a named season or holiday the offer text itself mentions (e.g. "black friday"); None = not stated
    # What the offer's own words state, kept as written; a part the text does not state is left empty.
    discount: Optional[str] = None  # "20% off", "$50 off", "free shipping"
    promo_code: Optional[str] = None
    conditions: Optional[str] = None  # "on orders over $50; new customers only"
    limited: Optional[bool] = None  # True only when the text itself says it is limited ("limited time", "while supplies last")
    # Added for Task 03 (VP-008): as published, never calculated. Older workers do not send these, so every one is optional.
    title: Optional[str] = None  # the offer's own name/heading when the structured data gives one
    valid_from: Optional[str] = None  # ISO date or date-time exactly as the page states it
    price: Optional[str] = None  # a price the offer states (JSON-LD Offer price), kept as text
    price_currency: Optional[str] = None
    # Added for Task 03A (VP-008 completion). Same rule: published words only, never calculated; older workers send none of these.
    description: Optional[str] = None  # the offer's own description when it differs from `text`
    discount_percent: Optional[float] = None  # 20.0 for "20% off"; only when the text states a percentage
    discount_amount: Optional[str] = None  # "$50" for "$50 off", kept as printed (no currency is assumed)
    availability: Optional[str] = None  # schema.org availability exactly as published (e.g. "LimitedAvailability"); never turned into a scarcity claim
    image_url: Optional[str] = None  # the offer's, or its product's / event's, own picture
    url: Optional[str] = None  # the page or link the offer itself points to (purchase / booking / details), absolute
    source_url: str
    method: str  # json-ld | page-text | tracked-element
    confidence: float
    basis: Optional[str] = None  # extracted | inferred: read as published vs. decided by a rule (provenance.py); the source address is source_url


class VideoItem(BaseModel):
    """A video the site itself publishes (VP-007). Nothing is searched for, downloaded or re-hosted: this is only the address and what the page printed about it."""
    url: str  # https/http address of the file or the embed
    kind: str  # file (a hosted video file or HLS playlist) | embed (a provider's player or watch page)
    provider: Optional[str] = None  # youtube | vimeo | wistia for an embed; None for a file
    title: Optional[str] = None  # title / aria-label / JSON-LD name / link text as published
    thumbnail_url: Optional[str] = None  # poster attribute, JSON-LD thumbnailUrl or og:image next to an og:video; never derived from the provider
    source_url: str  # the page the video was found on
    method: str  # video-tag | iframe | json-ld | og-video | link
    confidence: float
    basis: Optional[str] = None  # extracted | inferred: read as published vs. decided by a rule (provenance.py); the source address is source_url


class ContactPoint(BaseModel):
    """A contact detail the site publishes (VP-009): a phone or email link, a contact page, or a contact form. Business-owned details only."""
    kind: str  # phone | email | contact_page | contact_form | address | hours (address and hours are Task 03A additions; older readers ignore unknown kinds)
    value: str  # the number / address / URL / opening-hours text as published
    label: Optional[str] = None  # link text or form heading as published
    source_url: str
    method: str  # tel | mailto | link | form | json-ld | html-address | text
    confidence: float
    # Added for Task 03A (VP-009). A detail that belongs to one branch carries that branch's id (the `location_id` of an entry in `locations`).
    location_id: Optional[str] = None
    location_name: Optional[str] = None
    contact_type: Optional[str] = None  # schema.org ContactPoint.contactType as published ("customer service", "sales" ...)
    basis: Optional[str] = None  # extracted | inferred: read as published vs. decided by a rule (provenance.py); the source address is source_url


class SellingPoint(BaseModel):
    text: str
    kind: str  # guarantee | credential | experience | ownership | award | specialty | service_area | reason | other
    source_url: str
    method: str  # page-text
    confidence: float
    basis: Optional[str] = None  # extracted | inferred: read as published vs. decided by a rule (provenance.py); the source address is source_url


class FaqItem(BaseModel):
    question: str
    answer: str
    source_url: str
    method: str  # json-ld | microdata | page-markup
    confidence: float
    basis: Optional[str] = None  # extracted | inferred: read as published vs. decided by a rule (provenance.py); the source address is source_url


class FaqQuestion(BaseModel):
    """A question the site publishes (FAQPage / Question markup) with NO answer text. Kept apart from FaqItem so an answer is never invented
    and every consumer of `faqs` can keep relying on `answer`. The customer supplies the answer in review."""
    question: str
    source_url: str
    method: str  # json-ld | page-markup
    confidence: float
    basis: Optional[str] = None  # extracted | inferred: read as published vs. decided by a rule (provenance.py); the source address is source_url


class PublishedEvent(BaseModel):
    name: str
    start_date: Optional[str] = None  # as the page published it; None = not stated
    end_date: Optional[str] = None
    location: Optional[str] = None
    url: Optional[str] = None
    source_url: str
    method: str  # json-ld | microdata | page-markup
    confidence: float
    basis: Optional[str] = None  # extracted | inferred: read as published vs. decided by a rule (provenance.py); the source address is source_url


class CallToAction(BaseModel):
    url: str
    text: str
    intent: str  # booking | purchase | contact | quote | other
    detail: Optional[str] = None  # reservation | appointment | booking | shopping | quote | contact: the kind of link, from its own words
    source_url: str
    confidence: float
    method: Optional[str] = None  # anchor-text | booking-platform | cta-class (added in Phase 26; older rows have none)
    basis: Optional[str] = None  # extracted | inferred: read as published vs. decided by a rule (provenance.py); the source address is source_url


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
    basis: Optional[str] = None  # extracted | inferred: read as published vs. decided by a rule (provenance.py); the source address is source_url


class HistoryFact(BaseModel):
    """A statement about the company's history the site itself makes (founded, established, "since 1998", "over 20 years")."""
    text: str
    year: Optional[int] = None  # the founding year when the statement gives one
    source_url: str
    method: str  # json-ld | page-text
    confidence: float
    basis: Optional[str] = None  # extracted | inferred: read as published vs. decided by a rule (provenance.py); the source address is source_url


class PersonFact(BaseModel):
    """A person the business itself publishes (owner, founder, team member): name and role as the page words them, and their photo
    when the same card shows one. Never used on a video without the person's consent; the editor only ever lists them."""
    name: str
    role: Optional[str] = None
    image_url: Optional[str] = None
    source_url: str
    method: str  # json-ld | page-markup
    confidence: float
    basis: Optional[str] = None  # extracted | inferred: read as published vs. decided by a rule (provenance.py); the source address is source_url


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
    video_items: list[VideoItem] = Field(default_factory=list)  # the same videos with title, thumbnail, kind and source page; `videos` stays for older readers
    contact_points: list[ContactPoint] = Field(default_factory=list)  # every extra phone, email, contact page and contact form the site publishes
    # Structured signals from a page's own schema.org data (structured_facts.py); empty when a page has none.
    jobs: list[dict] = Field(default_factory=list)
    menu_items: list[dict] = Field(default_factory=list)
    listings: list[dict] = Field(default_factory=list)
    credentials: list[dict] = Field(default_factory=list)
    offers: list[Offer] = Field(default_factory=list)
    selling_points: list[SellingPoint] = Field(default_factory=list)
    about_text: Optional[str] = None
    about_source_url: Optional[str] = None
    about_method: Optional[str] = None  # json-ld | meta-tag | page-text: how the description was read (VO-05)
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
    # Questions the site published with no answer text ("question found, answer needed"). Additive; never holds an answer.
    unanswered_questions: list[FaqQuestion] = Field(default_factory=list)
    events: list[PublishedEvent] = Field(default_factory=list)
    # VO-05: where the business name came from (as published), and a per-section summary of extracted vs inferred facts (provenance.py).
    name_source_url: Optional[str] = None
    name_method: Optional[str] = None
    provenance: dict[str, dict] = Field(default_factory=dict)
    extraction_method: str = "scrapling_static"
    extracted_at: str = Field(default_factory=lambda: datetime.utcnow().isoformat() + "Z")


class JobUsage(BaseModel):
    pages_crawled: int = 0
    bytes_fetched: int = 0  # response body bytes read over the network for this job (pages, sitemap, robots, css)
    duration_ms: int = 0
    pages_blocked: int = 0  # pages that were a challenge / block page and were skipped
    # Live counters (kept from the remix-new-editor worker, whose status route and client type read these names). Counts only; no price is assumed.
    pages_fetched: int = 0  # documents read over the network
    elapsed_seconds: float = 0.0
    mode: str = ""  # the depth, plus "+render" when a browser was allowed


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
    cached_at: Optional[str] = None  # when a cache_hit result was first read from the site (ISO time)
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
