// src/lib/smartsalesStudioPractice.js
//
// "Practice Sales Call" for studios that hold a script, a page or a campaign but no Lead Finder record
// (Video Outreach, My Video Pages, Smart Speech). It reuses the existing mechanism, nothing new:
//   - the briefing slot (src/lib/smartsales/briefing.ts: saveBriefing / briefingFromProfile),
//   - the deep link (smartsalesLinks.js: openBusinessPractice -> goTo('smartsales', ...)).
//
// Honesty rules: only what the caller really holds is handed over. The business name and website the caller passes are saved as
// given (no lookup is made); an offer or script typed on the screen is a draft of the customer's own, so it is saved as
// `assumed` (shown as "AI-generated assumption" = simulated), never as discovered. Nobody is contacted and nothing is sent.
import { saveBriefing, industryIdFor, FACT_MAX } from './smartsales/briefing.ts';
import { openBusinessPractice } from './smartsalesLinks.js';

const str = (v, max) => (typeof v === 'string' || typeof v === 'number' ? String(v).replace(/\s+/g, ' ').trim().slice(0, max) : '');

/**
 * @param {{ businessName?: string, businessId?: string, website?: string, category?: string, offer?: string, script?: string, videoTitle?: string }} what
 * @returns {{ saved: boolean }} saved is false when no business name exists on the screen (only the navigation happens).
 */
export function practiceFromStudio(what = {}) {
  const name = str(what.businessName, 160);
  let saved = false;
  if (name) {
    try {
      // Built directly (not via briefingFromProfile, which reads a scraped website profile this screen does not have).
      const category = str(what.category, 80);
      const website = str(what.website, 200);
      const id = str(what.businessId, 120);
      const industryId = industryIdFor(category);
      const video = str(what.videoTitle, 160);
      const facts = [];
      const offer = str(what.offer, FACT_MAX - 20);
      const script = str(what.script, FACT_MAX - 30);
      if (offer) facts.push({ text: `Offer on this screen: ${offer}`, provenance: 'assumed' });
      if (script) facts.push({ text: `Draft script: ${script}`, provenance: 'assumed' });
      saved = !!saveBriefing({
        v: 1, source: 'video', businessName: name, facts, at: new Date().toISOString(),
        ...(id ? { businessId: id } : {}), ...(industryId ? { industryId } : {}), ...(category ? { category } : {}),
        ...(website ? { website } : {}), ...(video ? { videoTitle: video } : {}),
      });
    } catch { /* storage blocked: practice still opens with the id and name */ }
  }
  openBusinessPractice({ source: 'video', businessId: what.businessId, businessName: name || undefined });
  return { saved };
}
