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
 * The practice profile a personalized-video surface can build from the ids it really holds:
 * - `clientId` is a saved business/profile id,
 * - `videoId` is the saved project row the video belongs to.
 *
 * Either may be missing. When only the profile id exists it keeps the documented single-id contract (`id` is both ids);
 * a project id alone is sent as `videoId` only, so no businessId is ever invented for it.
 */
export function videoPracticeProfile({ clientId, videoId, businessName } = {}) {
  const profileId = clean(clientId, 120);
  const projectId = clean(videoId, 120);
  const name = clean(businessName, 160);
  const profile = {};
  if (profileId) {
    profile.id = profileId;
    profile.businessId = profileId;
  }
  if (projectId) profile.videoId = projectId;
  if (name) profile.businessName = name;
  return profile;
}

/**
 * The profile a personalized video was made for. `videoId` is the project/profile id the personalization hub holds; it is
 * passed so the app can tell which video the pitch is about. A caller that knows the business and the project separately
 * passes `businessId` + `videoId`; the single `id` form is kept for the hub, which only has a profile.
 */
export function videoPracticeParams(profile = {}) {
  const id = clean(profile.id, 120);
  const businessId = clean(profile.businessId, 120) ?? id;
  const videoId = clean(profile.videoId, 120) ?? id;
  const name = clean(profile.businessName ?? profile.name, 160);
  const params = { intent: 'practice', source: 'video' };
  if (businessId) params.businessId = businessId;
  if (videoId) params.videoId = videoId;
  if (name) params.businessName = name;
  return params;
}

export function openVideoPractice(profile) {
  return goTo('smartsales', videoPracticeParams(profile));
}

// ---- Cross-studio workflows -----------------------------------------------------------------------------------------------------
// The sources a briefing can come from. `leadfinder` and `video` are the original two; Scrapling (the website profile) and Asset Finder
// reuse the same contract. Only ids travel in the URL: the business facts go through src/lib/smartsales/briefing.ts (one local slot).
export const PRACTICE_SOURCES = ['leadfinder', 'scrapling', 'assetfinder', 'video', 'smartreports'];

/** Practice a sales call for a business whose facts a studio already holds. */
export function businessPracticeParams({ source = 'leadfinder', businessId, businessName, videoId } = {}) {
  const src = PRACTICE_SOURCES.includes(source) ? source : 'leadfinder';
  const params = { intent: 'practice', source: src };
  const id = clean(businessId, 120);
  const name = clean(businessName, 160);
  const vid = clean(videoId, 120);
  if (id) params.businessId = id;
  if (vid) params.videoId = vid;
  if (name) params.businessName = name;
  return params;
}
export const openBusinessPractice = (args) => goTo('smartsales', businessPracticeParams(args));

/** Free Practice preloaded with an industry and an objection (the objections most relevant to that business). Never starts a call. */
export function objectionPracticeParams({ source = 'leadfinder', businessName, industryId, objectionId } = {}) {
  const params = { intent: 'objections', source: PRACTICE_SOURCES.includes(source) ? source : 'leadfinder' };
  const name = clean(businessName, 160);
  const industry = clean(industryId, 60);
  const objection = clean(objectionId, 60);
  if (name) params.businessName = name;
  if (industry) params.industryId = industry;
  if (objection) params.objectionId = objection;
  return params;
}
export const openObjectionPractice = (args) => goTo('smartsales', objectionPracticeParams(args));

/** The studio's "Generate Sales Pitch" panel (local generator; no AI credits). */
export function pitchParams({ source = 'leadfinder', businessName, industryId } = {}) {
  const params = { intent: 'pitch', source: PRACTICE_SOURCES.includes(source) ? source : 'leadfinder' };
  const name = clean(businessName, 160);
  const industry = clean(industryId, 60);
  if (name) params.businessName = name;
  if (industry) params.industryId = industry;
  return params;
}
export const openPitch = (args) => goTo('smartsales', pitchParams(args));
