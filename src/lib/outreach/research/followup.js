// apps/video-outreach/src/lib/outreach/research/followup.js
//
// Talking points for a follow-up, from research the user has REVIEWED. They sit next to the measured follow-up score and never change it:
// the score comes only from what the prospect actually did (views, plays, clicks), as in followUp.js.
import { offerUsable } from './personalize.js';
import { suggestOpportunities } from './opportunities.js';

const text = (v) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, 120);

/**
 * @param {object|undefined} rec    the contact's research record (approvals and overrides)
 * @param {object|null} profile     its PublicBusinessProfile
 * @returns {{ label:string, text:string, sourceUrl?:string }[]}  at most `max`; empty when nothing was approved
 */
export function followUpTopics(rec, profile, { now = Date.now(), max = 3 } = {}) {
  if (!rec) return [];
  const a = rec.approved || {}; const o = rec.overrides || {};
  const out = [];
  const typedOffer = text(o.offer);
  if (typedOffer) out.push({ label: 'Their offer', text: typedOffer });
  else if (offerUsable(rec, now).ok) out.push({ label: 'Their offer', text: text(a.offer) });
  for (const [label, key] of [['A service they sell', 'service'], ['A product they sell', 'product']]) {
    const v = text(o[key]) || text(a[key]); if (v) out.push({ label, text: v });
  }
  // An idea counts only when the user approved this prospect's research and the evidence supports it; "not checked" ideas are never topics.
  const approvedAnything = Object.keys(a).some((k) => k !== 'approvedAt' && text(a[k]));
  if (approvedAnything && profile) {
    for (const s of suggestOpportunities(profile, { now })) {
      if (s.status === 'supported') out.push({ label: 'An idea with evidence', text: s.title, sourceUrl: s.evidence?.[0]?.sourceUrl });
    }
  }
  return out.slice(0, max);
}
