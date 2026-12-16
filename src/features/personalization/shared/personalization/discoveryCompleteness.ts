/**
 * What discovery found, per kind of content, in plain terms: found, partly found, not published on the pages that were
 * read, not found within the crawl limits, needs a browser, restricted, unavailable, or "a paid provider could try".
 *
 * Pure and deterministic. A website that simply does not publish a price or a quote is not a failure; it reads
 * "not published on scanned pages", and the video can still be personalized from the rest. Nothing here fetches,
 * and nothing here ever starts a paid provider: it only says whether one could be offered.
 */
import { CONTENT_CATEGORIES } from './discoveryContent'
import { isExpired, type BeamBusinessProfile } from './beamProfileContent'
import type { DiscoveredAsset } from './types'

export type CompletenessStatus =
  | 'discovered'
  | 'partial'
  | 'not-published'
  | 'not-found-within-limits'
  | 'needs-javascript'
  | 'needs-review'
  | 'restricted'
  | 'unavailable'
  | 'paid-fallback-available'

export interface CrawlFacts {
  pagesScanned?: number
  /** The crawl stopped at its page or time limit. */
  limitReached?: boolean
  /** Pages looked like empty JavaScript shells that were not rendered. */
  javascriptSuspected?: boolean
  /** robots.txt, a login wall or a CAPTCHA stopped the crawl. */
  restricted?: boolean
  /** The worker failed or timed out. */
  unavailable?: boolean
}

export interface CategoryCompleteness {
  id: string
  label: string
  status: CompletenessStatus
  count: number
  /** One plain sentence for the person. */
  note: string
}

export interface CompletenessInput {
  profile: BeamBusinessProfile | null | undefined
  assets: readonly DiscoveredAsset[]
  crawl?: CrawlFacts
  /** Which checklist ids were asked for; empty = all. */
  wanted?: readonly string[]
  /** A paid provider is configured AND the person allowed it. Only changes the wording of a missing, important category. */
  paidFallbackAllowed?: boolean
  now?: Date
}

const len = (v: ReadonlyArray<unknown> | null | undefined): number => (v ?? []).length
const assetCount = (assets: readonly DiscoveredAsset[], cats: readonly string[]) => assets.filter((a) => !a.rejected && cats.includes(a.category)).length

/** Categories whose absence matters for a personalized video; the others never trigger a paid-fallback offer. */
const IMPORTANT = new Set(['logos', 'products', 'services', 'info', 'contact'])

export function evaluateCompleteness(input: CompletenessInput): CategoryCompleteness[] {
  const { profile: p, assets, crawl = {}, now = new Date() } = input
  const wanted = new Set(input.wanted ?? [])
  const rows: CategoryCompleteness[] = []

  for (const c of CONTENT_CATEGORIES) {
    if (wanted.size > 0 && !wanted.has(c.id)) continue
    let count = 0
    let partial = ''
    let review = ''
    switch (c.id) {
      case 'logos': {
        const logos = assets.filter((a) => !a.rejected && a.category === 'logo')
        count = logos.length + len(p?.brand?.logo_variants)
        if (count > 0 && logos.length > 0 && logos.every((a) => a.subtype === 'favicon')) partial = 'Only the small site icon was found, not a full logo.'
        break
      }
      case 'products': {
        const prods = p?.products ?? []
        count = prods.length + assetCount(assets, c.assets)
        if (prods.length > 0 && !prods.some((x) => x.image_url || x.image_urls?.length) && assetCount(assets, c.assets) === 0) partial = 'Products were listed but no photos were tied to them.'
        break
      }
      case 'services': {
        const sv = p?.services ?? []
        count = sv.length + assetCount(assets, c.assets)
        if (sv.length > 0 && assetCount(assets, c.assets) === 0) partial = 'Services were listed but no photos were found for them.'
        break
      }
      case 'people': count = assetCount(assets, c.assets); break
      case 'locations': count = len(p?.locations) + assetCount(assets, c.assets); break
      case 'videos': count = len(p?.videos); break
      case 'offers': {
        const live = (p?.offers ?? []).filter((o) => !isExpired(o.valid_until, now))
        count = live.length
        if (len(p?.offers) > 0 && live.length === 0) review = 'Every offer found has expired.'
        else if (live.some((o) => !o.valid_until)) review = 'Some offers do not say when they end. Check them.'
        break
      }
      case 'testimonials': {
        count = len(p?.testimonials)
        if (count > 0) review = 'Get permission before using a customer’s words.'
        break
      }
      case 'info': count = [p?.name, p?.category, p?.address, p?.about_text].filter(Boolean).length + len(p?.opening_hours); break
      case 'contact': count = [p?.phone, p?.email].filter(Boolean).length + Object.keys(p?.social_profiles ?? {}).length; break
      case 'messaging': count = [p?.brand?.headline, p?.brand?.slogan, p?.brand?.messaging].filter(Boolean).length; break
      case 'ctas': count = len(p?.ctas); break
    }

    let status: CompletenessStatus
    let note: string
    if (count > 0) {
      if (partial) { status = 'partial'; note = partial }
      else if (review) { status = 'needs-review'; note = review }
      else { status = 'discovered'; note = `${count} found.` }
    } else if (review) {
      status = 'needs-review'; note = review
    } else if (crawl.restricted) {
      status = 'restricted'; note = 'The site asks automated tools to stay out of the pages that would hold this.'
    } else if (crawl.unavailable) {
      status = 'unavailable'; note = 'Discovery could not finish. Try again.'
    } else if (crawl.javascriptSuspected) {
      status = 'needs-javascript'; note = 'The pages looked empty until a browser renders them. Deep discovery can do that.'
    } else if (crawl.limitReached) {
      status = 'not-found-within-limits'; note = 'Not found in the pages read before the limit. A deeper run may find it.'
    } else {
      status = 'not-published'; note = `Not published on the ${crawl.pagesScanned ? `${crawl.pagesScanned} ` : ''}page${crawl.pagesScanned === 1 ? '' : 's'} that were read.`
    }
    if (count === 0 && IMPORTANT.has(c.id) && input.paidFallbackAllowed && (status === 'not-found-within-limits' || status === 'needs-javascript')) {
      status = 'paid-fallback-available'
      note += ' An approved paid provider could try, at a cost.'
    }
    rows.push({ id: c.id, label: c.label, status, count, note })
  }
  return rows
}

/** True when a paid provider would be worth offering: something important is missing for a reason a free tool could not settle. */
export function paidFallbackJustified(rows: readonly CategoryCompleteness[]): boolean {
  return rows.some((r) => r.status === 'paid-fallback-available')
}

export const COMPLETENESS_LABEL: Record<CompletenessStatus, string> = {
  discovered: 'Found',
  partial: 'Partly found',
  'not-published': 'Not published',
  'not-found-within-limits': 'Not found within limits',
  'needs-javascript': 'Needs a browser',
  'needs-review': 'Review first',
  restricted: 'Restricted',
  unavailable: 'Unavailable',
  'paid-fallback-available': 'Paid option available',
}
