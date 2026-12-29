/**
 * The page goals the owner can pick (VP-014). One table drives the picker's list, the template ranking, the headline wording and the
 * "why this one" sentence, so a goal cannot be selectable and then ignored.
 *   label  the words in the picker      goal  the phrase in the sentences      blocks  sections the design should have (templateMatch)
 *   prefer  what the design should be able to SHOW for this goal: capability -> weight (templateRecommend; counted only when present)
 *   cta     generic button words (no business fact)
 * Old keys stay readable: bookings -> booking, awareness -> intro.
 */
export const OBJECTIVES = Object.freeze({
  leads: { label: 'Get leads', goal: 'capture leads', blocks: ['ContactBand', 'Hero'], prefer: { form: 2 }, cta: ['Get in touch', 'Contact us', 'Send a message'] },
  video_outreach: { label: 'Personalized video outreach', goal: 'send a personalized video', blocks: ['Hero', 'ContactBand'], prefer: { videoFirst: 3, form: 1 }, cta: ['Watch your video', 'Reply to me', 'Book a quick call'] },
  agency: { label: 'Agency service presentation', goal: 'present your services', blocks: ['FeaturesCard', 'QuoteCard', 'ContactBand'], prefer: { cards: 2, quotes: 1, gallery: 1 }, cta: ['See our services', 'Talk to us', 'Start a project'] },
  audit: { label: 'Website audit', goal: 'share a website audit', blocks: ['FeaturesCard', 'ContactBand', 'FaqCard'], prefer: { cards: 2, faq: 1, form: 1 }, cta: ['See your audit', 'Review the findings', 'Book a review call'] },
  demo: { label: 'Product demonstration', goal: 'demonstrate a product', blocks: ['Hero', 'FeaturesCard', 'CtaBar'], prefer: { videoFirst: 3, cards: 1, offerBanner: 1 }, cta: ['Watch the demo', 'See how it works', 'Try it'] },
  promo: { label: 'Service promotion', goal: 'promote a service', blocks: ['CtaBar', 'FeaturesCard'], prefer: { offerBanner: 2, countdown: 1, cards: 1 }, cta: ['See the offer', 'Claim it', 'Learn more'] },
  booking: { label: 'Appointment booking', goal: 'get appointments booked', blocks: ['ContactBand', 'CtaBar'], prefer: { booking: 2, location: 1, form: 1 }, cta: ['Book now', 'Book a visit', 'Make a booking'] },
  intro: { label: 'Business introduction', goal: 'introduce the business', blocks: ['Showcase', 'FeaturesCard'], prefer: { gallery: 2, cards: 1, quotes: 1 }, cta: ['Learn more', 'Watch the video', 'See how it works'] },
  sales: { label: 'Sell products', goal: 'sell products', blocks: ['Grid', 'CtaBar', 'FeaturesCard'], prefer: { cards: 2, offerBanner: 1 }, cta: ['Shop now', 'See our products', 'Browse now'] },
});
const ALIAS = Object.freeze({ bookings: 'booking', awareness: 'intro' });
/** The keys shown in the picker, in order. */
export const OBJECTIVE_KEYS = Object.freeze(Object.keys(OBJECTIVES));
/** Any old or unknown key -> a known one (unknown falls back to leads). */
export const resolveObjective = (k) => { const key = ALIAS[k] || k; return OBJECTIVES[key] ? key : 'leads'; };
export const objectiveOf = (k) => OBJECTIVES[resolveObjective(k)];
export const objectiveLabel = (k) => objectiveOf(k).label;
export const objectiveGoal = (k) => objectiveOf(k).goal;
