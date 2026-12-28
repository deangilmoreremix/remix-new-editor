/**
 * Fixtures shaped like the documented public responses (RSS 2.0, Atom, the Bluesky app.bsky.* lexicon JSON, GDELT DOC 2.0).
 * They were written by hand from those formats, NOT recorded from live services (the build sandbox cannot reach them).
 */
export const PAGE_HTML = `<!doctype html><html><head><title>Bright Smile Dental | Family dentist in Leeds</title>
<meta name="description" content="Family dentistry, whitening and emergency appointments in Leeds.">
<link rel="canonical" href="/">
<link rel="icon" href="/favicon.ico">
<link rel="alternate" type="application/rss+xml" title="Blog" href="/blog/feed.xml">
<meta property="og:title" content="Bright Smile Dental: family dentist in Leeds">
<meta property="og:description" content="Gentle family dentistry, teeth whitening and same-day emergency appointments.">
<meta property="og:image" content="/img/share.jpg">
<meta property="og:type" content="website"><meta property="og:site_name" content="Bright Smile Dental">
</head><body><h1>Welcome</h1></body></html>`

export const PAGE_HTML_BARE = `<html><head><title>Joe</title></head><body></body></html>`

const item = (title: string, link: string, date: string, desc: string, cat: string) => `<item><title>${title}</title><link>${link}</link><pubDate>${date}</pubDate><description><![CDATA[<p>${desc}</p>]]></description><category>${cat}</category></item>`

export const RSS_XML = `<?xml version="1.0" encoding="UTF-8"?><rss version="2.0"><channel><title>Bright Smile Blog</title><link>https://competitor.example/blog</link>
${item('Teeth whitening: what to expect', 'https://competitor.example/blog/whitening', 'Mon, 08 Dec 2025 09:00:00 GMT', 'A guide to professional teeth whitening and aftercare.', 'whitening')}
${item('Invisalign vs braces for adults', 'https://competitor.example/blog/invisalign', 'Mon, 01 Dec 2025 09:00:00 GMT', 'Comparing Invisalign clear aligners with traditional braces for adult patients.', 'orthodontics')}
${item('Emergency dentist: when to call', 'https://competitor.example/blog/emergency', 'Mon, 24 Nov 2025 09:00:00 GMT', 'Knocked out tooth or severe pain: when emergency dentist care is needed.', 'emergency')}
${item('Invisalign aftercare tips', 'https://competitor.example/blog/aftercare', 'Mon, 17 Nov 2025 09:00:00 GMT', 'Caring for Invisalign aligners and retainers day to day.', 'orthodontics')}
${item('Teeth whitening myths', 'https://competitor.example/blog/myths', 'Mon, 10 Nov 2025 09:00:00 GMT', 'Common teeth whitening myths, debunked by our hygienist.', 'whitening')}
${item('Autumn check-up reminder', 'https://competitor.example/blog/autumn', 'Mon, 27 Oct 2025 09:00:00 GMT', 'Book your family check-up before winter.', 'news')}
</channel></rss>`

export const ATOM_XML = `<?xml version="1.0" encoding="utf-8"?><feed xmlns="http://www.w3.org/2005/Atom"><title>Own blog</title><link href="https://own.example/"/>
<entry><title>Our new opening hours</title><link href="https://own.example/hours"/><updated>2025-12-01T10:00:00Z</updated><summary>We now open on Saturdays for family check-up appointments.</summary></entry>
<entry><title>Check-up reminders</title><link href="https://own.example/checkup"/><updated>2025-09-01T10:00:00Z</updated><summary>Why a regular family check-up matters.</summary></entry></feed>`

export const JSON_FEED = JSON.stringify({ version: 'https://jsonfeed.org/version/1.1', title: 'JF', home_page_url: 'https://x.example/', items: [{ id: '1', title: 'Hello', url: 'https://x.example/1', date_published: '2025-12-05T10:00:00Z', content_text: 'First post' }] })

const post = (text: string, createdAt: string, likes: number, reposts: number, replies: number, extra: Record<string, unknown> = {}) => ({ post: { uri: 'at://x/app.bsky.feed.post/' + createdAt, likeCount: likes, repostCount: reposts, replyCount: replies, quoteCount: 0, indexedAt: createdAt, record: { $type: 'app.bsky.feed.post', text, createdAt }, ...extra } })

export const BSKY_PROFILE = JSON.stringify({ did: 'did:plc:abc123', handle: 'brightsmile.bsky.social', displayName: 'Bright Smile Dental', description: 'Family dentist in Leeds', followersCount: 412, followsCount: 120, postsCount: 230, createdAt: '2024-03-02T10:00:00.000Z' })

export const BSKY_FEED = JSON.stringify({ feed: [
  post('Teeth whitening is back this month. Book via the link https://competitor.example/book #whitening', '2025-12-10T09:00:00.000Z', 14, 3, 2),
  post('Meet our hygienist Priya, who answers your Invisalign questions', '2025-12-03T09:00:00.000Z', 22, 5, 4, { embed: { $type: 'app.bsky.embed.images#view' } }),
  { ...post('Reposted tip', '2025-12-02T09:00:00.000Z', 99, 99, 99), reason: { $type: 'app.bsky.feed.defs#reasonRepost' } },
  post('Emergency dentist hours over the holidays', '2025-11-26T09:00:00.000Z', 6, 1, 0),
] })

export const GDELT_JSON = JSON.stringify({ articles: [
  { url: 'https://news.example/a', title: 'Leeds dentist opens weekend clinic', seendate: '20251210T083000Z', domain: 'news.example', language: 'English', sourcecountry: 'United Kingdom' },
  { url: 'ftp://bad.example/x', title: 'Not http', seendate: '20251210T083000Z' },
  { url: 'https://other.example/b', title: 'Dental whitening trends', seendate: '20251209T120000Z', domain: 'other.example', language: 'English', sourcecountry: 'United States' },
] })
export const GDELT_THROTTLED = 'Please limit requests to one every 5 seconds or contact kalev.leetaru5@gmail.com for larger queries.'
