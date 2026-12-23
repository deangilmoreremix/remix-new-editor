/**
 * The profile as a page may see it: only what the owner approved (text facts, ticked items, rights-cleared pictures,
 * permitted quotes, ticked brand wording and social links). Everything else is null or dropped, so nothing unapproved
 * can reach buildProposals / applySiteProfile. Pure.
 */
import { publishable, personalBusinessEmail, needsOwnConfirmation } from './businessProfile.js';
import { classifyVideoUrl } from './factUtils.js';
import { aggregateShowable } from './testimonials.js';

const BRAND_KEYS = ['messaging', 'toneOfVoice', 'personality', 'headline', 'slogan', 'fonts'];

export function approvedView(profile) {
  if (!profile) return null;
  const pub = publishable(profile);
  const ok = new Set(profile.approvedFields || []);
  const business = {};
  Object.keys(profile.business || {}).forEach((k) => { business[k] = ok.has(`business.${k}`) ? profile.business[k] : null; });
  // An email that looks like a private person's reaches a page only after the owner confirmed it is the business's own.
  if (business.email && personalBusinessEmail(profile) && !(profile.ownConfirmed || []).includes('business.email')) business.email = null;
  // What the worker read beyond the basics: only what the owner ticked (videos also need a rights decision).
  const okExtra = new Set(profile.approvedExtras || []);
  const ticked = (l) => (Array.isArray(l) ? l.filter((i) => i?.approved && !i.rejected && !i.broken) : []);
  const brand = { ...(profile.brand || {}) };
  BRAND_KEYS.forEach((key) => { if (!okExtra.has(`brand.${key}`)) delete brand[key]; });
  // A colour the owner turned off on the review screen never reaches a page (VP-025).
  const off = new Set((brand.rejectedColors || []).map((c) => String(c).toLowerCase()));
  if (off.size) brand.colors = (brand.colors || []).filter((c) => !off.has(String(c).toLowerCase()));
  const extras = {};
  Object.keys(profile.extras || {}).forEach((k) => { extras[k] = ticked(profile.extras[k]); });
  return {
    ...profile, business, ...pub, brand,
    // A published rating is shown only with its count and its source.
    sellingPoints: ticked(profile.sellingPoints), ctas: ticked(profile.ctas),
    ratings: ticked(profile.ratings).filter(aggregateShowable), events: ticked(profile.events), team: ticked(profile.team), headlines: ticked(profile.headlines), industryHints: ticked(profile.industryHints),
    videos: ticked(profile.videos).filter((v) => ['owned', 'licensed'].includes(v.rights) && !!classifyVideoUrl(v.url)),
    contacts: ticked(profile.contacts).filter((c) => !needsOwnConfirmation(profile, c)),
    socialProfiles: Object.fromEntries(Object.entries(profile.socialProfiles || {}).filter(([k]) => okExtra.has(`social.${k}`))),
    // Questions the site asked with no answer are for the owner's review only: they never reach a page.
    openQuestions: [],
    extras,
  };
}
