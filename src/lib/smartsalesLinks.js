// src/lib/smartsalesLinks.js
//
// The deep links other studios use to send a customer into SmartSales AI (#/smartsales).
//
// Kept out of the components so the URL contract is testable without mounting a 4,500-line studio:
//   #/smartsales?intent=practice&source=leadfinder&businessId=…&businessName=…
//   #/smartsales?intent=practice&source=video&businessId=…&businessName=…&videoId=…
// SmartSalesPage forwards these to the app as query params (see practiceContext in SmartSalesPage.js).
//
// Only identifiers the caller really has are sent. Never invent an id, and never copy the record: the studio reads the
// business through its own session, not through the URL.
import { goTo } from './routeUrl.js';

const clean = (value, max = 200) => {
  if (value === null || value === undefined) return null;
  const text = String(value).trim();
  return text ? text.slice(0, max) : null;
};

/** The id and name a Lead Finder record exposes, without guessing fields it does not have. */
export function practiceTargetFor(lead) {
  const business = lead?.business || {};
  const id = clean(lead?.id ?? lead?.leadId ?? lead?.lead_id ?? business.placeId ?? business.place_id ?? business.id, 120);
  const name = clean(business.name ?? lead?.name, 160);
  return { id, name };
}

export function leadPracticeParams(lead) {
  const { id, name } = practiceTargetFor(lead);
  const params = { intent: 'practice', source: 'leadfinder' };
  if (id) params.businessId = id;
  if (name) params.businessName = name;
  return params;
}

export function openLeadPractice(lead) {
  return goTo('smartsales', leadPracticeParams(lead));
}

/**
 * The profile a personalized video was made for. `videoId` is the project/profile id the personalization hub holds; it is
 * passed so the app can tell which video the pitch is about.
 */
export function videoPracticeParams(profile = {}) {
  const id = clean(profile.id, 120);
  const name = clean(profile.businessName ?? profile.name, 160);
  const params = { intent: 'practice', source: 'video' };
  if (id) {
    params.businessId = id;
    params.videoId = id;
  }
  if (name) params.businessName = name;
  return params;
}

export function openVideoPractice(profile) {
  return goTo('smartsales', videoPracticeParams(profile));
}
