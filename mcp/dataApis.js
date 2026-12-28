// Read-only data APIs (SEO, lead enrichment, scraping/social-read, market data, web research) that run on the user's own key.
// A snapshot of the provider's catalog (names, inputs, listed prices), so searching is free and offline. Calls are checked against
// this list: only these names can be called, which keeps publishing and sandbox-control endpoints out. The price here is a guide;
// data_api_call asks for a fresh quote and refuses when it exceeds max_cost_usd.
export const DATA_API_DOMAINS = ['seo', 'lead_enrichment', 'scraping', 'market_data', 'web_research'];

export const DATA_APIS = [
 {
  "api_name": "ad-library-search",
  "description": "Search a platform's public ad-transparency library on Meta, Google, TikTok, or LinkedIn.",
  "domain": "lead_enrichment",
  "cost": 0.003,
  "dynamic_pricing": true,
  "input_fields": [
   "platform",
   "query",
   "country"
  ],
  "required_fields": []
 },
 {
  "api_name": "company-buying-signals",
  "description": "Look up buying and intent signals detected for a company by domain.",
  "domain": "lead_enrichment",
  "cost": 0.1,
  "dynamic_pricing": true,
  "input_fields": [
   "domain"
  ],
  "required_fields": []
 },
 {
  "api_name": "company-enrich",
  "description": "Look up firmographic data (industry, employee count, revenue, founded year) for a company by domain.",
  "domain": "lead_enrichment",
  "cost": 0.03,
  "dynamic_pricing": true,
  "input_fields": [
   "domain"
  ],
  "required_fields": []
 },
 {
  "api_name": "company-funding",
  "description": "A company's funding rounds and financing events, or the latest funding rounds across companies.",
  "domain": "lead_enrichment",
  "cost": 0.1,
  "dynamic_pricing": true,
  "input_fields": [
   "mode",
   "domain",
   "limit",
   "industry"
  ],
  "required_fields": []
 },
 {
  "api_name": "company-headcount-growth",
  "description": "Headcount growth over time and by department for a company, including job-change and promotion tracking.",
  "domain": "lead_enrichment",
  "cost": 0.1,
  "dynamic_pricing": true,
  "input_fields": [
   "domain",
   "timeframe_months"
  ],
  "required_fields": []
 },
 {
  "api_name": "company-job-postings",
  "description": "A company's currently open job postings, optionally filtered by department.",
  "domain": "lead_enrichment",
  "cost": 0.1,
  "dynamic_pricing": true,
  "input_fields": [
   "domain",
   "department"
  ],
  "required_fields": []
 },
 {
  "api_name": "company-products",
  "description": "Extract a company's products, plans, and prices from its own site by domain or a direct pricing-page URL.",
  "domain": "lead_enrichment",
  "cost": 0.02,
  "dynamic_pricing": true,
  "input_fields": [
   "domain",
   "direct_url"
  ],
  "required_fields": []
 },
 {
  "api_name": "company-technographics",
  "description": "Detect the technologies a company's website runs on, or find companies that use a given technology.",
  "domain": "lead_enrichment",
  "cost": 0.1,
  "dynamic_pricing": true,
  "input_fields": [
   "mode",
   "domain",
   "technology",
   "limit"
  ],
  "required_fields": []
 },
 {
  "api_name": "creators-analytics",
  "description": "Fetch one creator's performance analytics and audience demographics on Instagram, TikTok, or YouTube.",
  "domain": "lead_enrichment",
  "cost": 1.2,
  "dynamic_pricing": true,
  "input_fields": [
   "platform",
   "handle"
  ],
  "required_fields": []
 },
 {
  "api_name": "creators-lookalike",
  "description": "Find creators similar to a reference creator on Instagram, TikTok, or YouTube.",
  "domain": "lead_enrichment",
  "cost": 0.4,
  "dynamic_pricing": true,
  "input_fields": [
   "platform",
   "reference_handle",
   "limit"
  ],
  "required_fields": []
 },
 {
  "api_name": "creators-profile",
  "description": "Fetch one creator's profile, contacts, and stats on Instagram, TikTok, or YouTube.",
  "domain": "lead_enrichment",
  "cost": 1.5,
  "dynamic_pricing": true,
  "input_fields": [
   "platform",
   "handle"
  ],
  "required_fields": []
 },
 {
  "api_name": "creators-search",
  "description": "Find creators/influencers by natural-language query and/or structured filters (platform, niche, country, followers, engagement) on Instagram, TikTok, or YouTube.",
  "domain": "lead_enrichment",
  "cost": 0.02,
  "dynamic_pricing": true,
  "input_fields": [
   "query",
   "platform",
   "niche",
   "country",
   "min_followers",
   "max_followers",
   "min_engagement_rate",
   "limit"
  ],
  "required_fields": []
 },
 {
  "api_name": "email-verify",
  "description": "Verify deliverability of an email address and flag disposable, webmail, or gibberish addresses.",
  "domain": "lead_enrichment",
  "cost": 0.01,
  "dynamic_pricing": true,
  "input_fields": [
   "email"
  ],
  "required_fields": []
 },
 {
  "api_name": "linkedin-company-profile",
  "description": "Look up a LinkedIn company page's public data by LinkedIn URL or website domain.",
  "domain": "lead_enrichment",
  "cost": 0.1,
  "dynamic_pricing": true,
  "input_fields": [
   "linkedin_url",
   "domain"
  ],
  "required_fields": []
 },
 {
  "api_name": "linkedin-employees",
  "description": "List the employee roster for a company's LinkedIn page.",
  "domain": "lead_enrichment",
  "cost": 0.1,
  "dynamic_pricing": true,
  "input_fields": [
   "company_linkedin_url",
   "limit"
  ],
  "required_fields": []
 },
 {
  "api_name": "linkedin-people-search",
  "description": "Search LinkedIn members by keyword, company, and/or title.",
  "domain": "lead_enrichment",
  "cost": 0.1,
  "dynamic_pricing": true,
  "input_fields": [
   "query",
   "company",
   "title"
  ],
  "required_fields": []
 },
 {
  "api_name": "news-search",
  "description": "Search recent news by keyword/topic, or fetch a company's recent news by domain.",
  "domain": "lead_enrichment",
  "cost": 0.02,
  "dynamic_pricing": true,
  "input_fields": [
   "query",
   "domain",
   "country",
   "language",
   "limit"
  ],
  "required_fields": []
 },
 {
  "api_name": "people-rank-decision-makers",
  "description": "Rank a company's decision-makers, optionally narrowed to a department or function.",
  "domain": "lead_enrichment",
  "cost": 0.5,
  "dynamic_pricing": true,
  "input_fields": [
   "company_domain",
   "role_hint"
  ],
  "required_fields": []
 },
 {
  "api_name": "people-search",
  "description": "Look up a person's contact and professional profile by email, LinkedIn URL, or name plus company domain.",
  "domain": "lead_enrichment",
  "cost": 0.25,
  "dynamic_pricing": true,
  "input_fields": [
   "email",
   "first_name",
   "last_name",
   "company_domain",
   "linkedin_url"
  ],
  "required_fields": []
 },
 {
  "api_name": "company-public-financials",
  "description": "Public-company research data by stock ticker: profile, standardized financial statements, SEC filing metadata, or a real-time quote. Read-only research data only — no trading, portfolio, or investment-advice output.",
  "domain": "market_data",
  "cost": 0.1,
  "dynamic_pricing": true,
  "input_fields": [
   "mode",
   "ticker",
   "statement_type",
   "period",
   "limit"
  ],
  "required_fields": [
   "ticker"
  ]
 },
 {
  "api_name": "crypto-market-data",
  "description": "Public crypto market data: live price quote, coin profile, historical price series, top-coins market overview, or coin search. Read-only research data only — no wallet, trading, portfolio, or investment-advice output.",
  "domain": "market_data",
  "cost": 0.1,
  "dynamic_pricing": true,
  "input_fields": [
   "mode",
   "coin_id",
   "query",
   "vs_currency",
   "days",
   "limit"
  ],
  "required_fields": []
 },
 {
  "api_name": "ecommerce-keyword-metrics",
  "description": "Amazon-native keyword search-volume metrics, distinct from Google/web keyword volume.",
  "domain": "market_data",
  "cost": 0.1,
  "dynamic_pricing": true,
  "input_fields": [
   "keywords",
   "location",
   "language"
  ],
  "required_fields": [
   "keywords"
  ]
 },
 {
  "api_name": "ecommerce-marketplace-search",
  "description": "Search a marketplace's public product listings by keyword (Amazon, TikTok Shop). Read-only research data, no order placement.",
  "domain": "market_data",
  "cost": 0.1,
  "dynamic_pricing": true,
  "input_fields": [
   "marketplace",
   "keyword",
   "country",
   "limit"
  ],
  "required_fields": [
   "marketplace",
   "keyword"
  ]
 },
 {
  "api_name": "ecommerce-product-detail",
  "description": "Look up one marketplace product's current public listing details by ID (ASIN or product ID). Read-only research data.",
  "domain": "market_data",
  "cost": 0.1,
  "dynamic_pricing": true,
  "input_fields": [
   "marketplace",
   "item_id",
   "country"
  ],
  "required_fields": [
   "marketplace",
   "item_id"
  ]
 },
 {
  "api_name": "ecommerce-product-reviews",
  "description": "Retrieve public reviews for a marketplace product, where the upstream source supports review text/pagination. Currently supported for tiktok_shop only.",
  "domain": "market_data",
  "cost": 0.1,
  "dynamic_pricing": true,
  "input_fields": [
   "marketplace",
   "item_id",
   "limit",
   "cursor"
  ],
  "required_fields": [
   "marketplace",
   "item_id"
  ]
 },
 {
  "api_name": "market-stock-history",
  "description": "Daily end-of-day stock price history (OHLCV bars) by ticker, over a date range. Read-only research data only — no trading, portfolio, or investment-advice output.",
  "domain": "market_data",
  "cost": 0.05,
  "dynamic_pricing": true,
  "input_fields": [
   "ticker",
   "date_from",
   "date_to",
   "limit"
  ],
  "required_fields": [
   "ticker"
  ]
 },
 {
  "api_name": "market-stock-screener",
  "description": "Fundamental financial metrics/ratios (historical or latest snapshot) for a ticker, or a filter-based screener across US public companies. Read-only research data only — no trading, portfolio, or investment-advice output.",
  "domain": "market_data",
  "cost": 0.05,
  "dynamic_pricing": true,
  "input_fields": [
   "mode",
   "ticker",
   "period",
   "filters",
   "limit"
  ],
  "required_fields": []
 },
 {
  "api_name": "seo-keyword-trends",
  "description": "Fetch a daily relative search-interest time series for up to 5 keywords, similar to Google Trends' share-of-search view.",
  "domain": "scraping",
  "cost": 0.02,
  "dynamic_pricing": true,
  "input_fields": [
   "keywords",
   "location",
   "time_range"
  ],
  "required_fields": [
   "keywords"
  ]
 },
 {
  "api_name": "seo-yelp-reviews",
  "description": "Fetch public customer reviews, ratings, and review text for a Yelp business page.",
  "domain": "scraping",
  "cost": 0.02,
  "dynamic_pricing": true,
  "input_fields": [
   "business_url",
   "limit"
  ],
  "required_fields": [
   "business_url"
  ]
 },
 {
  "api_name": "social-read-posts",
  "description": "Fetch a public social media profile's recent posts on TikTok, Instagram, LinkedIn, Reddit, or Facebook.",
  "domain": "scraping",
  "cost": 0.02,
  "dynamic_pricing": true,
  "input_fields": [
   "platform",
   "username",
   "limit"
  ],
  "required_fields": []
 },
 {
  "api_name": "social-search-posts",
  "description": "Search public posts by keyword or hashtag on TikTok, Instagram, or YouTube.",
  "domain": "scraping",
  "cost": 0.02,
  "dynamic_pricing": true,
  "input_fields": [
   "platform",
   "query",
   "limit"
  ],
  "required_fields": []
 },
 {
  "api_name": "seo-ai-mentions",
  "description": "Search and analyze brand mentions, citations, share of voice, and top cited pages across AI search engines (ChatGPT and Google AI Overviews).",
  "domain": "seo",
  "cost": 0.0333,
  "dynamic_pricing": true,
  "input_fields": [
   "target",
   "platforms",
   "limit"
  ],
  "required_fields": [
   "target"
  ]
 },
 {
  "api_name": "seo-ai-mentions-metrics",
  "description": "Analyze aggregated LLM mentions, brand sentiment, and cross-competitor share of voice across ChatGPT and Google AI.",
  "domain": "seo",
  "cost": 0.02,
  "dynamic_pricing": true,
  "input_fields": [
   "target",
   "competitors",
   "platforms",
   "date_from",
   "date_to"
  ],
  "required_fields": [
   "target"
  ]
 },
 {
  "api_name": "seo-ai-response",
  "description": "Execute live prompt queries across frontier LLMs (ChatGPT GPT-5, Claude Sonnet 4.5, Gemini 2.5 Pro, Perplexity Sonar) with real-time web search and citation source extraction.",
  "domain": "seo",
  "cost": 0.025,
  "dynamic_pricing": true,
  "input_fields": [
   "prompt",
   "model",
   "web_search",
   "max_tokens",
   "country"
  ],
  "required_fields": [
   "prompt"
  ]
 },
 {
  "api_name": "seo-app-reviews",
  "description": "Fetch Apple App Store customer reviews, star ratings, review text, and app version for a mobile app.",
  "domain": "seo",
  "cost": 0.006,
  "dynamic_pricing": true,
  "input_fields": [
   "app_id",
   "location",
   "language",
   "depth"
  ],
  "required_fields": [
   "app_id"
  ]
 },
 {
  "api_name": "seo-backlinks",
  "description": "Analyze domain backlink profile, referring domains, domain authority rank, and link sources.",
  "domain": "seo",
  "cost": 0.05,
  "dynamic_pricing": true,
  "input_fields": [
   "domain",
   "limit",
   "include_subdomains"
  ],
  "required_fields": [
   "domain"
  ]
 },
 {
  "api_name": "seo-backlinks-history",
  "description": "Fetch historical backlink growth, referring domains, and link velocity trends over time.",
  "domain": "seo",
  "cost": 0.025,
  "dynamic_pricing": true,
  "input_fields": [
   "target",
   "date_from",
   "date_to"
  ],
  "required_fields": [
   "target"
  ]
 },
 {
  "api_name": "seo-backlinks-pages",
  "description": "Fetch top backlinked pages for a domain with incoming link metrics and HTTP status.",
  "domain": "seo",
  "cost": 0.02,
  "dynamic_pricing": true,
  "input_fields": [
   "target",
   "limit",
   "include_subdomains"
  ],
  "required_fields": [
   "target"
  ]
 },
 {
  "api_name": "seo-business-listings",
  "description": "Search global business directory listings by keyword, category, and location with verified contact details, ratings, and coordinates.",
  "domain": "seo",
  "cost": 0.005,
  "dynamic_pricing": true,
  "input_fields": [
   "keyword",
   "location",
   "limit"
  ],
  "required_fields": []
 },
 {
  "api_name": "seo-business-profile",
  "description": "Fetch Google My Business verified profile details, categories, contact information, ratings, and coordinates.",
  "domain": "seo",
  "cost": 0.003,
  "dynamic_pricing": true,
  "input_fields": [
   "keyword",
   "location",
   "language",
   "place_id",
   "cid"
  ],
  "required_fields": [
   "keyword"
  ]
 },
 {
  "api_name": "seo-business-reviews",
  "description": "Fetch Google My Business customer reviews, ratings, review timestamps, and owner responses for a local business.",
  "domain": "seo",
  "cost": 0.0083,
  "dynamic_pricing": true,
  "input_fields": [
   "keyword",
   "location",
   "language",
   "depth",
   "extended"
  ],
  "required_fields": [
   "keyword"
  ]
 },
 {
  "api_name": "seo-business-updates",
  "description": "Fetch Google My Business posts, announcements, and updates.",
  "domain": "seo",
  "cost": 0.003,
  "dynamic_pricing": true,
  "input_fields": [
   "keyword",
   "location",
   "language"
  ],
  "required_fields": [
   "keyword"
  ]
 },
 {
  "api_name": "seo-domain-overview",
  "description": "Analyze domain organic traffic, ranking keywords distribution, top performing pages, and SERP competitors.",
  "domain": "seo",
  "cost": 0.05,
  "dynamic_pricing": true,
  "input_fields": [
   "domain",
   "location",
   "language",
   "limit"
  ],
  "required_fields": [
   "domain"
  ]
 },
 {
  "api_name": "seo-google-qa",
  "description": "Fetch Google My Business Questions and Answers live from Google search.",
  "domain": "seo",
  "cost": 0.003,
  "dynamic_pricing": true,
  "input_fields": [
   "keyword",
   "location",
   "language",
   "depth"
  ],
  "required_fields": [
   "keyword"
  ]
 },
 {
  "api_name": "seo-google-serp",
  "description": "Fetch a location- and device-specific Google organic search-result snapshot with normalized rankings, URLs, titles, and SERP features.",
  "domain": "seo",
  "cost": 0.001,
  "dynamic_pricing": true,
  "input_fields": [
   "keyword",
   "location",
   "language",
   "device",
   "depth"
  ],
  "required_fields": [
   "keyword"
  ]
 },
 {
  "api_name": "seo-keyword-overview",
  "description": "Get DataForSEO Labs comprehensive keyword metrics, search intent, and difficulty for multiple keywords.",
  "domain": "seo",
  "cost": 0.01,
  "dynamic_pricing": true,
  "input_fields": [
   "keywords",
   "location",
   "language"
  ],
  "required_fields": [
   "keywords"
  ]
 },
 {
  "api_name": "seo-keyword-research",
  "description": "Discover search volume, CPC, keyword difficulty, intent, and high-value keyword ideas for SEO campaigns.",
  "domain": "seo",
  "cost": 0.017,
  "dynamic_pricing": true,
  "input_fields": [
   "keyword",
   "location",
   "language",
   "limit"
  ],
  "required_fields": [
   "keyword"
  ]
 },
 {
  "api_name": "seo-keywords-for-keywords",
  "description": "Discover Google Ads keyword ideas and suggested expansions from seed keywords.",
  "domain": "seo",
  "cost": 0.01,
  "dynamic_pricing": true,
  "input_fields": [
   "keywords",
   "location",
   "language",
   "limit"
  ],
  "required_fields": [
   "keywords"
  ]
 },
 {
  "api_name": "seo-keywords-search-volume",
  "description": "Fetch Google Ads monthly search volume, competition level, low/high CPC bid ranges, and search trends.",
  "domain": "seo",
  "cost": 0.005,
  "dynamic_pricing": true,
  "input_fields": [
   "keywords",
   "location",
   "language"
  ],
  "required_fields": [
   "keywords"
  ]
 },
 {
  "api_name": "seo-lighthouse-audit",
  "description": "Run on-page Google Lighthouse audit evaluating Core Web Vitals, Performance, Accessibility, Best Practices, and SEO.",
  "domain": "seo",
  "cost": 0.017,
  "dynamic_pricing": true,
  "input_fields": [
   "url",
   "device"
  ],
  "required_fields": [
   "url"
  ]
 },
 {
  "api_name": "seo-local-serp",
  "description": "Search Google Maps and Local Finder for local business rankings, map pack positions, star ratings, coordinates, and contact details.",
  "domain": "seo",
  "cost": 0.0033,
  "dynamic_pricing": true,
  "input_fields": [
   "keyword",
   "location",
   "language",
   "depth",
   "search_type",
   "device"
  ],
  "required_fields": [
   "keyword"
  ]
 },
 {
  "api_name": "seo-rank-track",
  "description": "Track target domain search ranking position for a keyword against live Google organic search results.",
  "domain": "seo",
  "cost": 0.001,
  "dynamic_pricing": true,
  "input_fields": [
   "keyword",
   "target_domain",
   "location",
   "language",
   "device",
   "depth"
  ],
  "required_fields": [
   "keyword"
  ]
 },
 {
  "api_name": "seo-rank-track-batch",
  "description": "Track Google organic search ranking positions for up to 50 keywords against a target domain in batch.",
  "domain": "seo",
  "cost": 0.001,
  "dynamic_pricing": true,
  "input_fields": [
   "keywords",
   "target_domain",
   "location",
   "language",
   "device",
   "depth"
  ],
  "required_fields": [
   "keywords"
  ]
 },
 {
  "api_name": "seo-ranked-keywords",
  "description": "Fetch the organic keywords a domain ranks for, with position, ranking URL, search volume, keyword difficulty and intent.",
  "domain": "seo",
  "cost": 0.015,
  "dynamic_pricing": true,
  "input_fields": [
   "target",
   "location",
   "language",
   "limit",
   "max_position",
   "min_search_volume"
  ],
  "required_fields": [
   "target"
  ]
 },
 {
  "api_name": "seo-related-keywords",
  "description": "Discover DataForSEO Labs related search keywords, difficulty, search volume, and SERP info.",
  "domain": "seo",
  "cost": 0.01,
  "dynamic_pricing": true,
  "input_fields": [
   "keyword",
   "location",
   "language",
   "depth",
   "limit"
  ],
  "required_fields": [
   "keyword"
  ]
 },
 {
  "api_name": "seo-relevant-pages",
  "description": "Fetch top organic ranking pages and ranking keyword counts for a target domain.",
  "domain": "seo",
  "cost": 0.01,
  "dynamic_pricing": true,
  "input_fields": [
   "target",
   "location",
   "language",
   "limit"
  ],
  "required_fields": [
   "target"
  ]
 },
 {
  "api_name": "seo-serp-competitors",
  "description": "Find which domains rank across a set of keywords, with keyword count, average position, visibility and estimated traffic.",
  "domain": "seo",
  "cost": 0.0144,
  "dynamic_pricing": true,
  "input_fields": [
   "keywords",
   "location",
   "language",
   "limit"
  ],
  "required_fields": [
   "keywords"
  ]
 },
 {
  "api_name": "seo-youtube-organic",
  "description": "Fetch YouTube organic search rankings and video results for any query.",
  "domain": "seo",
  "cost": 0.003333,
  "dynamic_pricing": true,
  "input_fields": [
   "keyword",
   "location",
   "language",
   "device",
   "depth",
   "os",
   "search_param",
   "tag",
   "method",
   "priority"
  ],
  "required_fields": [
   "keyword"
  ]
 },
 {
  "api_name": "seo-youtube-video-comments",
  "description": "Fetch user comments, replies, and like statistics for any YouTube video (billed per 20 comments).",
  "domain": "seo",
  "cost": 0.003333,
  "dynamic_pricing": true,
  "input_fields": [
   "video_id",
   "depth",
   "location",
   "language",
   "tag",
   "method",
   "priority"
  ],
  "required_fields": [
   "video_id"
  ]
 },
 {
  "api_name": "seo-youtube-video-info",
  "description": "Fetch complete YouTube video metadata, engagement stats, channel details, and tags (3x SERP).",
  "domain": "seo",
  "cost": 0.01,
  "dynamic_pricing": true,
  "input_fields": [
   "video_id",
   "location",
   "language",
   "os",
   "tag",
   "method",
   "priority"
  ],
  "required_fields": [
   "video_id"
  ]
 },
 {
  "api_name": "seo-youtube-video-subtitles",
  "description": "Extract complete closed captions, subtitles, and transcript text from any YouTube video (3x SERP).",
  "domain": "seo",
  "cost": 0.01,
  "dynamic_pricing": true,
  "input_fields": [
   "video_id",
   "subtitles_language",
   "subtitles_translate_language",
   "location",
   "language",
   "os",
   "tag",
   "method",
   "priority"
  ],
  "required_fields": [
   "video_id"
  ]
 },
 {
  "api_name": "research-web-answer",
  "description": "Get a cited answer to a question from the web, or run a deep multi-query web search with reasoning.",
  "domain": "web_research",
  "cost": 0.05,
  "dynamic_pricing": true,
  "input_fields": [
   "mode",
   "question",
   "query",
   "deep_search_mode",
   "num_results",
   "urls",
   "include_domains",
   "exclude_domains"
  ],
  "required_fields": []
 }
];

const byName = new Map(DATA_APIS.map((a) => [a.api_name, a]));
export const findDataApi = (name) => byName.get(String(name || '')) || null;

/** Free text and/or domain filter over the snapshot, cheapest-relevant first. */
export function searchDataApis({ query, domain, limit } = {}) {
  const q = String(query || '').toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
  const cap = Math.min(Math.max(Number(limit) || 20, 1), 50);
  const scored = DATA_APIS
    .filter((a) => !domain || a.domain === domain)
    .map((a) => {
      const hay = `${a.api_name} ${a.description} ${a.domain}`.toLowerCase();
      return { a, score: q.length ? q.filter((w) => hay.includes(w)).length : 1 };
    })
    .filter((r) => r.score > 0)
    .sort((x, y) => y.score - x.score || x.a.cost - y.a.cost);
  return { apis: scored.slice(0, cap).map((r) => r.a), total_matches: scored.length };
}
