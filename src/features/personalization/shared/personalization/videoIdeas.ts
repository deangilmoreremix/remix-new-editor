/**
 * Video ideas from what the website published. Deterministic and labelled as suggestions: each idea names the
 * facts it rests on, and an idea appears only when those facts exist. Nothing about the business's performance,
 * weaknesses or results is ever stated, and nothing here starts a video.
 */
import type { BeamBusinessProfile } from './beamProfileContent'
import { isExpired, offerTerms } from './beamProfileContent'

/** `sourceUrl`: the page the fact behind the idea was found on. `needs`: something the customer must confirm before it is used. */
export interface VideoIdea { id: string; title: string; because: string; sourceUrl?: string; needs?: string }

const SEASONAL = /\b(black friday|cyber monday|christmas|holiday|summer|winter|spring|autumn|fall|back[- ]to[- ]school|valentine|easter|halloween|new year|mother'?s day|father'?s day)\b/i
export const isSeasonalOffer = (text: string): boolean => SEASONAL.test(text)

const n = (v: ReadonlyArray<unknown> | null | undefined): number => (v ?? []).length

export function videoIdeas(profile: BeamBusinessProfile | null | undefined, now: Date = new Date()): VideoIdea[] {
  if (!profile) return []
  const ideas: VideoIdea[] = []
  const liveOffers = (profile.offers ?? []).filter((o) => !isExpired(o.valid_until, now))
  const priced = (profile.products ?? []).filter((p) => p.price)
  if (liveOffers.length) {
    const seasonal = liveOffers.find((o) => isSeasonalOffer(o.text))
    const lead = seasonal ?? liveOffers[0]
    const terms = offerTerms(lead)
    ideas.push({ id: 'offer', title: seasonal ? 'Seasonal promotion video' : 'Promotion video', because: `Their site publishes ${liveOffers.length === 1 ? 'an offer' : `${liveOffers.length} offers`}: “${lead.text}”${terms ? ` (${terms})` : ''}.`, sourceUrl: lead.source_url, ...(lead.valid_until ? {} : { needs: 'The offer states no end date: confirm it is still running' }) })
  }
  if (n(profile.products) >= 2) ideas.push({ id: 'showcase', title: 'Product showcase', because: `${n(profile.products)} products are listed${priced.length ? `, ${priced.length} with a published price` : ''}.` })
  if (n(profile.services) >= 1) ideas.push({ id: 'service-intro', title: 'Service introduction', because: `${n(profile.services)} service${n(profile.services) === 1 ? ' is' : 's are'} described.` })
  if (n(profile.locations) > 1) ideas.push({ id: 'branches', title: 'One video per branch', because: `${n(profile.locations)} locations are listed, each with its own address.` })
  if ((profile.events ?? []).length) ideas.push({ id: 'event', title: 'Event announcement', because: `“${profile.events![0].name}” is published${profile.events![0].start_date ? ` for ${profile.events![0].start_date}` : ''}.` })
  if ((profile.testimonials ?? []).some((t) => t.author)) ideas.push({ id: 'proof', title: 'Customer story', because: 'Named customer quotes are published. Get permission before using one.' })
  if ((profile.ctas ?? []).some((c) => c.intent === 'booking')) ideas.push({ id: 'booking', title: 'Booking invitation', because: 'A booking link is published.' })
  const rating = profile.rating_summary
  if (rating && Number.isFinite(rating.value) && rating.source_url) ideas.push({ id: 'rating', title: 'Show your published rating', because: `The site publishes ${rating.value}${rating.best ? ` out of ${rating.best}` : ''}${rating.count ? ` from ${rating.count} reviews` : ''}.`, sourceUrl: rating.source_url })
  const guarantee = (profile.selling_points ?? []).find((sp) => sp.kind === 'guarantee')
  if (guarantee) ideas.push({ id: 'guarantee', title: 'Lead with the guarantee', because: `They state: “${guarantee.text}”.`, sourceUrl: guarantee.source_url })
  const featured = [...(profile.products ?? []), ...(profile.services ?? [])].find((x) => x.featured && x.name)
  if (featured) ideas.push({ id: 'featured', title: `Feature ${featured.name}`, because: 'The page marks it as featured, a best seller or most popular.', sourceUrl: featured.source_url })
  const story = (profile.testimonials ?? []).find((t) => t.kind === 'success_story')
  if (story) ideas.push({ id: 'story', title: story.about ? `Tell the story: ${story.about}` : 'Tell a customer success story', because: 'A case study is published.', sourceUrl: story.source_url, needs: 'Confirm the customer has agreed to their story being shown' })
  return ideas
}
