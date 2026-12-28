/**
 * Reports built from public data: publishing frequency, social presence, competitor comparison, content gaps and
 * social-sharing (Open Graph) improvements. Pure; no cheerio or network, so it is safe in the browser as well.
 */
import type { ReportDoc } from '../reputation/reportDoc'
import type { ContentGap, Topic } from './tfidf'
import type { BskyPost, BskyProfile, GdeltArticle, OgData } from './publicIntelParsers'

export const PRIVATE_ANALYTICS_NOTE = 'Private analytics (Instagram, TikTok and Meta insights, reach, impressions, audience demographics) are not available to this tool. It reads only public web pages, public feeds and public Bluesky data, so figures show what is visible from outside, not what the account owner sees.'
export const GDELT_CREDIT = 'News search data from the GDELT Project (https://www.gdeltproject.org).'

const DAY = 86_400_000

export interface FrequencyReport {
  count: number
  firstDate?: string
  lastDate?: string
  spanDays: number
  postsPerWeek: number | null
  avgGapDays: number | null
  medianGapDays: number | null
  daysSinceLast: number | null
  last30: number
  prev30: number
  trend: 'rising' | 'falling' | 'steady' | 'insufficient data'
  activity: 'active' | 'slowing' | 'dormant' | 'insufficient data'
  weekdayCounts: Record<string, number>
  note: string
}

const WD = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

/** Publishing rhythm from item dates. `nowIso` is passed in so the result is reproducible. */
export function publishingFrequency(dates: ReadonlyArray<string | undefined>, nowIso: string): FrequencyReport {
  const now = Date.parse(nowIso)
  const ts = dates.map((d) => (d ? Date.parse(d) : NaN)).filter((t) => Number.isFinite(t) && t <= now + DAY).sort((a, b) => a - b)
  const weekdayCounts: Record<string, number> = Object.fromEntries(WD.map((w) => [w, 0]))
  for (const t of ts) weekdayCounts[WD[new Date(t).getUTCDay()]] += 1
  const count = ts.length
  const note = 'Based only on the dated items visible publicly. A feed or profile that shows only recent items understates older activity.'
  if (count < 2) return { count, firstDate: ts[0] ? new Date(ts[0]).toISOString() : undefined, lastDate: ts[0] ? new Date(ts[0]).toISOString() : undefined, spanDays: 0, postsPerWeek: null, avgGapDays: null, medianGapDays: null, daysSinceLast: ts[0] ? Math.floor((now - ts[0]) / DAY) : null, last30: 0, prev30: 0, trend: 'insufficient data', activity: 'insufficient data', weekdayCounts, note }
  const gaps = ts.slice(1).map((t, i) => (t - ts[i]) / DAY)
  const sorted = [...gaps].sort((a, b) => a - b)
  const median = sorted.length % 2 ? sorted[(sorted.length - 1) / 2] : (sorted[sorted.length / 2 - 1] + sorted[sorted.length / 2]) / 2
  const spanDays = (ts[ts.length - 1] - ts[0]) / DAY
  const avgGap = gaps.reduce((a, b) => a + b, 0) / gaps.length
  const daysSinceLast = Math.floor((now - ts[ts.length - 1]) / DAY)
  const last30 = ts.filter((t) => now - t <= 30 * DAY).length
  const prev30 = ts.filter((t) => now - t > 30 * DAY && now - t <= 60 * DAY).length
  const coversPrev = ts[0] <= now - 45 * DAY
  const trend: FrequencyReport['trend'] = !coversPrev ? 'insufficient data' : last30 > prev30 * 1.25 + 0.5 ? 'rising' : last30 < prev30 * 0.75 - 0.5 ? 'falling' : 'steady'
  const activity: FrequencyReport['activity'] = daysSinceLast > Math.max(60, avgGap * 4) ? 'dormant' : daysSinceLast > Math.max(21, avgGap * 2.5) ? 'slowing' : 'active'
  const r = (n: number): number => Math.round(n * 10) / 10
  return { count, firstDate: new Date(ts[0]).toISOString(), lastDate: new Date(ts[ts.length - 1]).toISOString(), spanDays: r(spanDays), postsPerWeek: spanDays > 0 ? r((count - 1) / (spanDays / 7)) : null, avgGapDays: r(avgGap), medianGapDays: r(median), daysSinceLast, last30, prev30, trend, activity, weekdayCounts, note }
}

const fq = (f: FrequencyReport): string[] => f.count < 2
  ? [`Only ${f.count} dated item${f.count === 1 ? '' : 's'} found, which is too few to describe a rhythm.`]
  : [
    `${f.count} dated items between ${f.firstDate?.slice(0, 10)} and ${f.lastDate?.slice(0, 10)}.`,
    `About ${f.postsPerWeek} per week; typical gap ${f.medianGapDays} days (average ${f.avgGapDays}).`,
    `Last item ${f.daysSinceLast} day${f.daysSinceLast === 1 ? '' : 's'} before the report date (${f.activity}).`,
    `Last 30 days: ${f.last30}; the 30 days before: ${f.prev30} (trend: ${f.trend}).`,
  ]

export function publishingFrequencyReport(entries: Array<{ label: string; frequency: FrequencyReport }>): ReportDoc {
  return {
    id: 'publishing-frequency', title: 'Publishing frequency report', label: 'Indicative',
    sections: entries.length ? entries.map((e) => ({ heading: e.label, bullets: [...fq(e.frequency), `Busiest weekdays: ${Object.entries(e.frequency.weekdayCounts).sort((a, b) => b[1] - a[1]).filter(([, n]) => n > 0).slice(0, 2).map(([d, n]) => `${d} (${n})`).join(', ') || 'none'}.`] })) : [{ heading: 'No feeds or profiles found', paragraphs: ['No dated feed or Bluesky posts were available, so no rhythm can be reported.'] }],
    footnotes: [entries[0]?.frequency.note ?? 'Based only on publicly visible dated items.', PRIVATE_ANALYTICS_NOTE],
  }
}

export interface OgCheck { id: string; label: string; ok: boolean; severity: 'high' | 'medium' | 'low'; detail: string; fix?: string }

export function ogChecks(og: OgData): OgCheck[] {
  const c: OgCheck[] = []
  const add = (id: string, label: string, ok: boolean, severity: OgCheck['severity'], detail: string, fix?: string) => c.push({ id, label, ok, severity, detail, fix })
  const title = og.ogTitle ?? ''
  add('og-title', 'og:title present', !!title, 'high', title ? `“${title}”` : 'Missing', 'Add <meta property="og:title"> with the page’s real title.')
  if (title) add('og-title-length', 'og:title length', title.length >= 15 && title.length <= 70, 'low', `${title.length} characters`, 'Aim for roughly 15 to 70 characters so it is not cut off when shared.')
  const desc = og.ogDescription ?? ''
  add('og-description', 'og:description present', !!desc, 'high', desc ? `“${desc.slice(0, 120)}”` : 'Missing', 'Add <meta property="og:description"> with one or two plain sentences.')
  if (desc) add('og-description-length', 'og:description length', desc.length >= 50 && desc.length <= 200, 'low', `${desc.length} characters`, 'Aim for roughly 50 to 200 characters.')
  add('og-image', 'og:image present', !!og.ogImage, 'high', og.ogImage ?? 'Missing', 'Add an og:image so shared links show a picture. 1200 x 630 pixels is the common size.')
  if (og.ogImage) {
    add('og-image-https', 'og:image uses https', og.ogImage.startsWith('https://'), 'medium', og.ogImage.startsWith('https://') ? 'https' : 'http', 'Serve the image over https; some platforms will not show insecure images.')
    add('og-image-size', 'og:image dimensions declared', !!(og.ogImageWidth && og.ogImageHeight), 'low', og.ogImageWidth && og.ogImageHeight ? `${og.ogImageWidth} x ${og.ogImageHeight}` : 'Not declared', 'Add og:image:width and og:image:height so the preview renders before the image loads.')
    if (og.ogImageWidth && og.ogImageHeight) add('og-image-min', 'og:image large enough', og.ogImageWidth >= 600 && og.ogImageHeight >= 315, 'medium', `${og.ogImageWidth} x ${og.ogImageHeight}`, 'Use an image at least 600 x 315 pixels, ideally 1200 x 630.')
    add('og-image-alt', 'og:image:alt present', !!og.ogImageAlt, 'low', og.ogImageAlt ? `“${og.ogImageAlt}”` : 'Missing', 'Add og:image:alt describing the picture, for accessibility.')
  }
  add('og-url', 'og:url or canonical present', !!(og.ogUrl || og.canonical), 'medium', og.ogUrl ?? og.canonical ?? 'Missing', 'Set og:url (and a canonical link) so shares of different URLs count together.')
  add('og-type', 'og:type present', !!og.ogType, 'low', og.ogType ?? 'Missing', 'Add og:type (for example website or article).')
  add('og-site-name', 'og:site_name present', !!og.ogSiteName, 'low', og.ogSiteName ?? 'Missing', 'Add og:site_name with the brand name.')
  add('twitter-card', 'twitter:card present', !!og.twitterCard, 'medium', og.twitterCard ?? 'Missing', 'Add <meta name="twitter:card" content="summary_large_image"> for a large preview on X.')
  add('meta-description', 'Meta description present', !!og.metaDescription, 'medium', og.metaDescription ? `${og.metaDescription.length} characters` : 'Missing', 'Add a meta description; some networks fall back to it.')
  return c
}

export function ogImprovementReport(og: OgData, label = 'This page'): ReportDoc {
  const checks = ogChecks(og)
  const failed = checks.filter((x) => !x.ok)
  const rank = { high: 0, medium: 1, low: 2 }
  failed.sort((a, b) => rank[a.severity] - rank[b.severity])
  return {
    id: 'og-improvements', title: `Social sharing preview: ${label}`, label: 'Indicative',
    sections: [
      { heading: 'Summary', paragraphs: [`${checks.length - failed.length} of ${checks.length} checks passed for ${og.url}.`] },
      { heading: 'To fix', bullets: failed.length ? failed.map((f) => `[${f.severity}] ${f.label}: ${f.detail}. ${f.fix ?? ''}`.trim()) : ['Nothing to fix: the basic sharing tags are present.'] },
      { heading: 'Passed', bullets: checks.filter((x) => x.ok).map((x) => `${x.label}: ${x.detail}`) },
    ],
    footnotes: ['Checks read the tags in the page’s HTML only. They do not test how each platform renders the preview, and they do not fetch the image.'],
  }
}

export interface SocialSnapshot {
  label: string
  url?: string
  og?: OgData
  frequency?: FrequencyReport
  bluesky?: { profile: BskyProfile; posts: BskyPost[] }
}

const ogScore = (og?: OgData): string => { if (!og) return 'not checked'; const c = ogChecks(og); return `${c.filter((x) => x.ok).length}/${c.length} checks` }
export const blueskyEngagement = (posts: BskyPost[]): { original: number; avgLikes: number; avgReposts: number; avgReplies: number } => {
  const own = posts.filter((p) => !p.isRepost)
  const avg = (f: (p: BskyPost) => number): number => (own.length ? Math.round((own.reduce((a, p) => a + f(p), 0) / own.length) * 10) / 10 : 0)
  return { original: own.length, avgLikes: avg((p) => p.likes), avgReposts: avg((p) => p.reposts), avgReplies: avg((p) => p.replies) }
}

function snapshotBullets(s: SocialSnapshot): string[] {
  const out: string[] = []
  out.push(`Sharing preview: ${ogScore(s.og)}.`)
  out.push(s.frequency ? (s.frequency.postsPerWeek === null ? 'Publishing rhythm: not enough dated items.' : `Publishing rhythm: about ${s.frequency.postsPerWeek} per week (${s.frequency.activity}).`) : 'Publishing rhythm: no feed found.')
  if (s.bluesky) {
    const e = blueskyEngagement(s.bluesky.posts)
    out.push(`Bluesky @${s.bluesky.profile.handle}: ${s.bluesky.profile.followers} followers, ${s.bluesky.profile.posts} posts. Across ${e.original} recent original posts: ${e.avgLikes} likes, ${e.avgReposts} reposts, ${e.avgReplies} replies on average.`)
  } else out.push('Bluesky: no handle supplied.')
  return out
}

export function socialPresenceAssessment(own: SocialSnapshot, extraChannels: string[] = []): ReportDoc {
  const gaps: string[] = []
  if (!own.og?.ogImage) gaps.push('Shared links have no preview image.')
  if (!own.frequency || own.frequency.count < 2) gaps.push('No public feed with dated items was found, so a publishing rhythm cannot be shown.')
  else if (own.frequency.activity !== 'active') gaps.push(`Publishing looks ${own.frequency.activity}: the last item was ${own.frequency.daysSinceLast} days before the report date.`)
  if (!own.bluesky) gaps.push('No Bluesky account was supplied or found.')
  return {
    id: 'social-presence', title: `Social presence assessment: ${own.label}`, label: 'Indicative',
    sections: [
      { heading: 'What is publicly visible', bullets: snapshotBullets(own) },
      ...(extraChannels.length ? [{ heading: 'Other channels you named', bullets: extraChannels.map((c) => `${c}: not read. Only public web pages, feeds and Bluesky are read.`) }] : []),
      { heading: 'Gaps worth attention', bullets: gaps.length ? gaps : ['No obvious gaps in what is visible from outside.'] },
    ],
    footnotes: [PRIVATE_ANALYTICS_NOTE],
  }
}

export function socialCompetitorAssessment(own: SocialSnapshot | null, competitor: SocialSnapshot): ReportDoc {
  const rows = (s: SocialSnapshot) => [`${s.label}`, ...snapshotBullets(s).map((b) => `  ${b}`)]
  const notes: string[] = []
  if (own?.frequency?.postsPerWeek != null && competitor.frequency?.postsPerWeek != null) {
    const diff = Math.round((competitor.frequency.postsPerWeek - own.frequency.postsPerWeek) * 10) / 10
    notes.push(diff > 0 ? `The competitor publishes about ${diff} more item(s) per week than you, on the feeds that could be read.` : diff < 0 ? `You publish about ${Math.abs(diff)} more item(s) per week than the competitor, on the feeds that could be read.` : 'Both publish at about the same rate on the feeds that could be read.')
  }
  return {
    id: 'social-competitor', title: `Social competitor assessment: ${competitor.label}`, label: 'Indicative',
    sections: [
      { heading: 'Competitor', bullets: rows(competitor) },
      ...(own ? [{ heading: 'You', bullets: rows(own) }] : []),
      { heading: 'Reading', bullets: notes.length ? notes : ['Add your own site or Bluesky handle to compare side by side.'] },
    ],
    footnotes: ['Comparisons use only what could be fetched publicly, and a small sample can mislead.', PRIVATE_ANALYTICS_NOTE],
  }
}

export function contentGapReport(gaps: ContentGap[], competitorTopics: Topic[], competitorLabel: string, sampleSize: { competitorDocs: number; ownDocs: number }): ReportDoc {
  return {
    id: 'content-gap', title: `Content gap report vs ${competitorLabel}`, label: 'Indicative',
    sections: [
      { heading: 'Topics the competitor covers that you do not', bullets: gaps.length ? gaps.map((g) => `${g.topic} (in ${g.competitorDocs} competitor items)`) : [sampleSize.ownDocs === 0 ? 'No text from your own business was supplied, so there is nothing to compare against.' : 'No clear gaps found in the items that could be read.'], quotes: gaps.slice(0, 5).flatMap((g) => g.examples.slice(0, 1).map((t) => ({ text: t, source: 'competitor item' }))) },
      { heading: 'Competitor’s strongest topics', bullets: competitorTopics.slice(0, 10).map((t) => `${t.term} (${t.docCount} item${t.docCount === 1 ? '' : 's'})`) },
    ],
    footnotes: [`Topics come from TF-IDF word scoring over ${sampleSize.competitorDocs} competitor item(s) and ${sampleSize.ownDocs} of yours. It finds repeated words and phrases, not meaning, so check each topic before acting.`, 'Suggested use: pick one or two gaps that fit your business and write about them in your own words.'],
  }
}

export function newsSection(articles: GdeltArticle[], query: string): ReportDoc {
  return {
    id: 'news', title: `Recent news mentions: ${query}`, label: 'Indicative',
    sections: [{ heading: 'Articles', bullets: articles.length ? articles.map((a) => `${a.title} (${a.domain ?? 'unknown source'}${a.seenAt ? `, ${a.seenAt.slice(0, 10)}` : ''}) ${a.url}`) : ['No articles were returned.'] }],
    footnotes: [GDELT_CREDIT, 'GDELT lists what its crawler saw; it is not a complete record of coverage.'],
  }
}
