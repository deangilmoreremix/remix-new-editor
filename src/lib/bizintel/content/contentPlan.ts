/**
 * Content plans built from the business profile alone. Pure and deterministic: the same profile, options and start date
 * always give the same plan, with no network calls, no clock and no randomness.
 *
 * Everything here is a SUGGESTION. Captions are drafts with [bracketed] places for the owner's real details, so the plan
 * never states a price, result, award or claim the business has not supplied.
 */
import { addDays, iso, occasionsBetween, parseIso, seasonOn, seasonsAround, type Occasion, type Region, type Season } from './occasions'

export interface BusinessProfileInput {
  name: string
  industry?: string
  services?: string[]
  products?: string[]
  audience?: string
  tone?: string[]
  valueProposition?: string
  location?: string
  keyMessages?: string[]
  /** Services customers praise, e.g. from the reputation analysis. */
  praisedServices?: string[]
}

export interface PlanOptions {
  /** ISO date (YYYY-MM-DD). Required so the plan is reproducible. */
  startDate: string
  horizonDays?: 30 | 60 | 90
  region?: Region
  postsPerWeek?: number
  platforms?: string[]
}

export type Pillar = 'educate' | 'promote' | 'proof' | 'behind-the-scenes' | 'engage' | 'awareness' | 'seasonal'

export interface PlannedPost {
  date: string
  weekday: string
  platform: string
  pillar: Pillar
  format: string
  subject: string
  idea: string
  caption: string
  hashtags: string[]
  cta: string
  occasion?: string
}

export interface PromoWindow { occasionId: string; name: string; date: string; promoStart: string; kind: Occasion['kind']; idea: string; offerPlaceholder: string }
export interface SeasonalCampaign { name: string; window: { start: string; end: string }; angle: string; hook: string; posts: string[]; cta: string }
export interface CampaignBlueprint { id: 'product-promotion' | 'brand-awareness' | 'customer-education'; title: string; objective: string; message: string; outline: string[]; cta: string; measure: string[] }
export interface PlanPhase { name: string; days: string; focus: string; watch: string[] }

export interface ContentPlan {
  label: 'Suggestions'
  notice: string
  businessName: string
  startDate: string
  endDate: string
  horizonDays: number
  region: Region
  postsPerWeek: number
  platforms: string[]
  phases: PlanPhase[]
  calendar: PlannedPost[]
  promoCalendar: PromoWindow[]
  seasonalCampaigns: SeasonalCampaign[]
  postIdeas: string[]
  captions: string[]
  blogIdeas: string[]
  campaigns: CampaignBlueprint[]
}

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
/** Weekday numbers used for 1..7 posts per week, in order of preference (Mon, Wed, Fri, Tue, Thu, Sat, Sun). */
const POST_DAYS = [1, 3, 5, 2, 4, 6, 0]
const PILLARS: Pillar[] = ['educate', 'promote', 'proof', 'behind-the-scenes', 'engage', 'awareness']

export const PLAN_NOTICE = 'These are suggestions generated from your business profile, not predictions. Words in [brackets] are for you to fill in with true details. Nothing here has been checked against your prices, stock or opening times.'

const FORMATS: Record<string, Record<Pillar, string>> = {
  instagram: { educate: 'carousel', promote: 'reel', proof: 'single image quote', 'behind-the-scenes': 'story', engage: 'story poll', awareness: 'reel', seasonal: 'carousel' },
  facebook: { educate: 'text post with image', promote: 'photo post', proof: 'photo with quote', 'behind-the-scenes': 'short video', engage: 'question post', awareness: 'link or video', seasonal: 'photo post' },
  linkedin: { educate: 'text post', promote: 'document post', proof: 'text post with quote', 'behind-the-scenes': 'photo post', engage: 'poll', awareness: 'article share', seasonal: 'text post' },
  tiktok: { educate: 'short video', promote: 'short video', proof: 'short video', 'behind-the-scenes': 'short video', engage: 'short video', awareness: 'short video', seasonal: 'short video' },
  x: { educate: 'thread', promote: 'post with image', proof: 'quote post', 'behind-the-scenes': 'photo post', engage: 'question post', awareness: 'post with link', seasonal: 'post with image' },
  bluesky: { educate: 'thread', promote: 'post with image', proof: 'quote post', 'behind-the-scenes': 'photo post', engage: 'question post', awareness: 'post with link', seasonal: 'post with image' },
}
const formatFor = (platform: string, pillar: Pillar): string => (FORMATS[platform] ?? FORMATS.facebook)[pillar]

const clean = (v: string | undefined): string => (v ?? '').replace(/\s+/g, ' ').trim()
const uniq = (xs: string[]): string[] => [...new Set(xs.map(clean).filter(Boolean))]
const cap = (s: string): string => (s ? s[0].toUpperCase() + s.slice(1) : s)

function subjectsOf(p: BusinessProfileInput): string[] {
  const praised = uniq(p.praisedServices ?? [])
  const list = uniq([...praised, ...(p.services ?? []), ...(p.products ?? [])])
  return list.length ? list.slice(0, 12) : [clean(p.industry) || 'what we do']
}

function hashtagsFor(p: BusinessProfileInput, subject: string): string[] {
  const tag = (s: string): string => '#' + s.replace(/[^\p{L}\p{N} ]/gu, '').split(' ').filter(Boolean).map(cap).join('')
  const out = [subject, p.industry ?? '', p.location ?? '', p.name].map(clean).filter((s) => s && s !== 'what we do').map(tag).filter((t) => t.length > 2 && t.length <= 30)
  return [...new Set(out)].slice(0, 4)
}

const CTA: Record<Pillar, string> = {
  educate: 'Save this for later', promote: '[Book / order / enquire here]', proof: 'Tell us your story', 'behind-the-scenes': 'Say hello in the comments',
  engage: 'Vote or reply below', awareness: 'Follow for more', seasonal: '[Your seasonal offer or booking link]',
}

function captionFor(pillar: Pillar, p: BusinessProfileInput, subject: string, occasion?: Occurrence): string {
  const n = clean(p.name) || 'We'
  const loc = clean(p.location) ? ` in ${clean(p.location)}` : ''
  const aud = clean(p.audience) || 'our customers'
  switch (pillar) {
    case 'educate': return `What to look for when choosing ${subject}${loc}. [Add your top 2-3 practical tips.] ${CTA.educate}.`
    case 'promote': return `${cap(subject)} at ${n}. [One sentence on what it is and who it helps.] [Add price, availability or an offer only if it is true today.] ${CTA.promote}.`
    case 'proof': return `A customer said: “[Paste a real review, with the customer’s permission]” — [Customer name]. Thank you. ${CTA.proof}.`
    case 'behind-the-scenes': return `A look behind the scenes at ${n}: [what is happening today, in a sentence]. ${CTA['behind-the-scenes']}.`
    case 'engage': return `Question for ${aud}: [ask something about ${subject} that is easy to answer in a word]. ${CTA.engage}.`
    case 'awareness': return `${n}${loc}: [one line on what you do and for whom]. ${CTA.awareness}.`
    case 'seasonal': return `${occasion ? occasion.name : 'This season'} is coming. [How ${subject} fits ${occasion ? occasion.angle : 'the season'}.] ${CTA.seasonal}.`
  }
}

function ideaFor(pillar: Pillar, subject: string, occasion?: Occurrence): string {
  switch (pillar) {
    case 'educate': return `A short how-to or checklist about ${subject}`
    case 'promote': return `Feature ${subject}: what it is, who it suits, how to start`
    case 'proof': return `A real customer quote about ${subject} (with permission)`
    case 'behind-the-scenes': return `Show how ${subject} is made, prepared or delivered`
    case 'engage': return `A quick poll or question about ${subject}`
    case 'awareness': return 'Introduce the business: who you are, where you are, what you stand for'
    case 'seasonal': return `${occasion ? occasion.name : 'Seasonal'} tie-in for ${subject}`
  }
}

type Occurrence = Occasion & { promoStart: string }

export function generateContentPlan(profile: BusinessProfileInput, options: PlanOptions): ContentPlan {
  const start = parseIso(options.startDate)
  const horizonDays = options.horizonDays ?? 30
  if (![30, 60, 90].includes(horizonDays)) throw new Error('horizonDays must be 30, 60 or 90')
  const region: Region = options.region ?? 'GLOBAL'
  const postsPerWeek = Math.min(7, Math.max(1, Math.round(options.postsPerWeek ?? 3)))
  const platforms = uniq(options.platforms?.length ? options.platforms.map((x) => x.toLowerCase()) : ['instagram', 'facebook', 'linkedin'])
  const startIso = iso(start)
  const endIso = iso(addDays(start, horizonDays - 1))
  const subjects = subjectsOf(profile)
  const occasions = occasionsBetween(startIso, endIso, region)
  const days = new Set(POST_DAYS.slice(0, postsPerWeek))

  const calendar: PlannedPost[] = []
  let n = 0
  for (let i = 0; i < horizonDays; i += 1) {
    const d = addDays(start, i)
    const date = iso(d)
    const dueOccasion = occasions.find((o) => o.promoStart <= date && date <= o.date && o.kind !== 'awareness')
    const isOccasionDay = occasions.find((o) => o.date === date)
    if (!days.has(d.getUTCDay()) && !isOccasionDay) continue
    const seasonal = Boolean(isOccasionDay) || (Boolean(dueOccasion) && n % 2 === 1)
    const pillar: Pillar = seasonal ? 'seasonal' : PILLARS[n % PILLARS.length]
    const subject = subjects[n % subjects.length]
    const platform = platforms[n % platforms.length]
    const occ = isOccasionDay ?? (seasonal ? dueOccasion : undefined)
    calendar.push({
      date, weekday: WEEKDAYS[d.getUTCDay()], platform, pillar, format: formatFor(platform, pillar), subject,
      idea: ideaFor(pillar, subject, occ), caption: captionFor(pillar, profile, subject, occ), hashtags: hashtagsFor(profile, subject), cta: CTA[pillar], occasion: occ?.name,
    })
    n += 1
  }

  const promoCalendar: PromoWindow[] = occasions.map((o) => ({
    occasionId: o.id, name: o.name, date: o.date, promoStart: o.promoStart < startIso ? startIso : o.promoStart, kind: o.kind,
    idea: `Start teasing ${o.leadDays >= 28 ? 'about four weeks' : o.leadDays >= 14 ? 'about two weeks' : 'about a week'} ahead around ${o.angle}.`,
    offerPlaceholder: o.kind === 'shopping' ? '[your offer, only if you will honour it]' : '[your message or opening hours]',
  }))

  const seasonList: Season[] = seasonsAround(startIso, region).filter((s) => s.end >= startIso && s.start <= endIso)
  const seasonalCampaigns: SeasonalCampaign[] = [
    ...seasonList.map((s) => ({
      name: `${s.name} campaign`, window: { start: s.start < startIso ? startIso : s.start, end: s.end > endIso ? endIso : s.end }, angle: s.angle,
      hook: `[${s.name}] ${s.angle}: where ${subjects[0]} fits`,
      posts: [`Introduce ${subjects[0]} for ${s.name.toLowerCase()}`, `A practical ${s.name.toLowerCase()} tip for ${clean(profile.audience) || 'customers'}`, `A real customer moment from ${s.name.toLowerCase()} (with permission)`],
      cta: '[Your booking or enquiry link]',
    })),
    ...promoCalendar.filter((o) => o.kind !== 'awareness').slice(0, 6).map((o) => ({
      name: o.name, window: { start: o.promoStart, end: o.date }, angle: occasions.find((x) => x.id === o.occasionId)!.angle, hook: `${o.name}: ${subjects[0]}`,
      posts: [`Announce ${o.name} plans`, `A reminder with the key details ${o.offerPlaceholder}`, `Last call before ${o.name}`], cta: '[Your offer or booking link]',
    })),
  ]

  const season = seasonOn(startIso, region)
  const first = subjects[0]
  const postIdeas = uniq([
    ...subjects.slice(0, 6).flatMap((s) => [`How to choose ${s}`, `${cap(s)}: the questions customers ask most`, `A day in the life: ${s}`]),
    `Meet the team at ${clean(profile.name)}`, `${season.name} ideas for ${clean(profile.audience) || 'your customers'}`, `Myth or fact: [a common belief about ${clean(profile.industry) || first}]`,
  ]).slice(0, 18)

  const captions = calendar.slice(0, 12).map((c) => c.caption)

  const blogIdeas = uniq([
    ...subjects.slice(0, 4).flatMap((s) => [`How to choose ${s}: a buyer’s checklist`, `${cap(s)} FAQs: what to ask before you book or buy`, `What to expect from ${s}`]),
    `${season.name} guide: getting ready${clean(profile.industry) ? ` (${clean(profile.industry)})` : ''}`,
    clean(profile.location) ? `A local guide for ${clean(profile.location)}: [topic your customers care about]` : '',
    `Common mistakes people make with ${first}`,
    `The story behind ${clean(profile.name)}`,
  ]).slice(0, 12)

  const aud = clean(profile.audience) || 'your customers'
  const campaigns: CampaignBlueprint[] = [
    { id: 'product-promotion', title: `Product and service promotion: ${first}`, objective: `Help ${aud} understand ${first} and take a next step.`, message: clean(profile.valueProposition) || '[Your one-sentence reason to choose this]',
      outline: [`Week 1: introduce ${first} (what and for whom)`, 'Week 2: show how it works, step by step', 'Week 3: answer the top objections and questions', 'Week 4: a customer story with permission, then a clear call to action'], cta: '[Book / order / enquire]', measure: ['Enquiries or bookings that mention the campaign', 'Clicks on the link', 'Saves and replies'] },
    { id: 'brand-awareness', title: 'Brand awareness', objective: `Make ${clean(profile.name)} easy to recognise and remember for ${aud}.`, message: (profile.keyMessages ?? []).map(clean).filter(Boolean)[0] ?? '[Your brand in one line]',
      outline: ['Introduce who you are and where you work', 'Share the story or values behind the business', 'Show the team and the place', 'Feature local or community moments', 'Invite people to follow and share'], cta: 'Follow us', measure: ['Reach and profile visits', 'New followers', 'Shares'] },
    { id: 'customer-education', title: 'Customer education', objective: `Teach ${aud} something useful about ${clean(profile.industry) || first}, so they trust you before they buy.`, message: 'Helpful first, promotional second.',
      outline: [`Explain the basics of ${first}`, 'Debunk one common myth', 'Walk through a checklist customers can use', 'Answer three real questions customers asked', 'Summarise it into a saveable guide'], cta: 'Save the guide / ask us a question', measure: ['Saves and shares', 'Questions received', 'Time spent on guide pages'] },
  ]

  const phaseDefs: Array<[string, string, string[]]> = [
    ['Foundation', 'Introduce the business and what it offers, and set a steady rhythm.', ['Reach', 'Follows', 'Profile visits']],
    ['Engage and educate', 'Teach, ask questions, and show the people and the work.', ['Saves', 'Replies', 'Shares']],
    ['Convert and review', 'Promote clearly, share customer stories with permission, then review what worked.', ['Enquiries', 'Bookings or orders', 'Link clicks']],
  ]
  const phases: PlanPhase[] = phaseDefs.slice(0, horizonDays === 30 ? 1 : horizonDays === 60 ? 2 : 3).map(([name, focus, watch], i) => {
    const from = i * 30 + 1
    const to = horizonDays === 30 ? 30 : Math.min(horizonDays, (i + 1) * 30)
    return { name: `${name} (days ${from}-${to})`, days: `${from}-${to}`, focus, watch }
  })

  return { label: 'Suggestions', notice: PLAN_NOTICE, businessName: clean(profile.name), startDate: startIso, endDate: endIso, horizonDays, region, postsPerWeek, platforms, phases, calendar, promoCalendar, seasonalCampaigns, postIdeas, captions, blogIdeas, campaigns }
}

export function planToMarkdown(plan: ContentPlan): string {
  const L: string[] = [`# ${plan.horizonDays}-day content plan for ${plan.businessName} (suggestions)`, `_${plan.notice}_`, `${plan.startDate} to ${plan.endDate}, ${plan.postsPerWeek} posts a week on ${plan.platforms.join(', ')}.`, '']
  L.push('## Phases', ...plan.phases.map((p) => `- ${p.name}: ${p.focus} Watch: ${p.watch.join(', ')}.`), '')
  L.push('## Calendar', ...plan.calendar.map((c) => `- ${c.date} (${c.weekday}) ${c.platform}, ${c.format}: ${c.idea}${c.occasion ? ` [${c.occasion}]` : ''}`), '')
  L.push('## Promo calendar', ...plan.promoCalendar.map((p) => `- ${p.name} on ${p.date}; start ${p.promoStart}. ${p.idea}`), '')
  L.push('## Blog ideas', ...plan.blogIdeas.map((b) => `- ${b}`), '')
  return L.join('\n')
}
