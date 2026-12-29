/**
 * Guards for "Create draft page" (VP-012 D4). Pure.
 *
 *   approvedFactCount(profile)      how many approved facts / items / pictures the page could actually use
 *   isEmptyProfile(profile)         nothing approved: the page would keep the design's sample wording
 *   pageTitleFor(profile, website)  the business name, else the website's host, else "New page"
 */
import { approvedView } from '../enhance/approvedView.js';

const LISTS = ['products', 'services', 'offers', 'faqs', 'locations', 'testimonials', 'videos', 'contacts', 'assets', 'sellingPoints', 'ctas'];

export function approvedFactCount(profile) {
  const view = approvedView(profile);
  if (!view) return 0;
  const facts = Object.values(view.business || {}).filter((f) => f && String(f.value ?? '').trim()).length;
  return facts + LISTS.reduce((n, k) => n + (Array.isArray(view[k]) ? view[k].length : 0), 0);
}

export const isEmptyProfile = (profile) => approvedFactCount(profile) === 0;

export const EMPTY_PROFILE_WARNING = 'Nothing is approved yet, so this page would keep the design\'s sample wording (such as a made-up company name and quotes). Approve some facts above, or press the button again to create it anyway.';

export function pageTitleFor(profile, website = '') {
  const name = String(profile?.business?.name?.value || '').trim();
  if (name) return name.slice(0, 120);
  for (const w of [website, profile?.website]) {
    try { const host = new URL(/^https?:\/\//i.test(String(w)) ? String(w) : `https://${w}`).hostname.replace(/^www\./, ''); if (host.includes('.')) return host; } catch { /* next */ }
  }
  return 'New page';
}
