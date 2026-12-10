import type { BusinessDiscoveryRecord } from './types'

export type WebsiteType = NonNullable<BusinessDiscoveryRecord['websiteType']>

const SOCIAL = /(^|\.)(facebook\.com|fb\.com|fb\.me|instagram\.com|tiktok\.com|twitter\.com|x\.com|linkedin\.com|youtube\.com|youtu\.be|pinterest\.com|wa\.me|linktr\.ee|snapchat\.com)$/
const DIRECTORY = /(^|\.)(yelp\.com|yellowpages\.com|yp\.com|tripadvisor\.com|mapquest\.com|bbb\.org|manta\.com|foursquare\.com|angi\.com|angieslist\.com|thumbtack\.com|nextdoor\.com|superpages\.com|whitepages\.com|citysearch\.com|opentable\.com|zomato\.com|booksy\.com|vagaro\.com|fresha\.com|google\.com|business\.site|goo\.gl|maps\.app\.goo\.gl)$/

/**
 * Classifies how a business's listed website presents (ported idea from local-business-scraper's
 * `website_type`: Legit Website / Social Media Page / Yellow Pages Link / No Website).
 */
export function classifyWebsiteType(url: string | undefined | null): WebsiteType {
  const raw = (url ?? '').trim()
  if (!raw) return 'no_website'
  let host: string
  try {
    host = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`).hostname.toLowerCase().replace(/^www\./, '')
  } catch {
    return 'no_website'
  }
  if (!host || !host.includes('.')) return 'no_website'
  if (SOCIAL.test(host)) return 'social_media'
  if (DIRECTORY.test(host)) return 'directory_listing'
  return 'legit_website'
}

/** Additive: stamps `websiteType` on records that lack it. Never changes any other field. */
export function withWebsiteType<T extends BusinessDiscoveryRecord>(records: T[]): T[] {
  return records.map((r) => (r.websiteType ? r : { ...r, websiteType: classifyWebsiteType(r.website) }))
}
