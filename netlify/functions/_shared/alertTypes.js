/** Owner alert types shared by the push and e-mail paths. */
export const CATEGORY_BY_TYPE = Object.freeze({
  new_lead: 'New lead',
  high_interest: 'Retarget',
  followup_opportunity: 'Retarget',
  interest_surge: 'Retarget',
  returning_engagement: 'Retarget',
  milestone: 'Video',
  pricing_cta: 'Video',
  contact_cta: 'Video',
  post_published: 'Publishing',
  post_failed: 'Publishing',
});

/** Results of the owner's own scheduled posts: always shown, they are not part of the retarget opt-in list. */
export const PUBLISH_TYPES = Object.freeze(['post_published', 'post_failed']);

/** Labels for the generic `category` column (owner_notifications.category). */
export const CATEGORY_LABELS = Object.freeze({
  leads: 'Lead', hot_prospects: 'Hot prospect', video_engagement: 'Video', personalization: 'Personalization',
  video_production: 'Video', image_production: 'Image', social: 'Publishing', email_outreach: 'Email',
  analytics: 'Analytics', workflows: 'Workflow', account: 'Account', system: 'Alert',
});

/** The retarget alert types the owner opts into one by one (enabled_types). Every other type (studio, system, ...) follows the push switch only. */
export const RETARGET_TYPES = Object.freeze(Object.keys(CATEGORY_BY_TYPE).filter((t) => !PUBLISH_TYPES.includes(t)));

/** A same-site relative link ("/path"), or null. Never "//host", "/\\host", an absolute URL, or text with control characters. */
export function safeActionUrl(raw) {
  const u = String(raw ?? '');
  if (u === '/') return '/';
  if (u.length === 0 || u.length > 500 || !/^\/[^/\\]/.test(u)) return null;
  for (let i = 0; i < u.length; i += 1) if (u.charCodeAt(i) < 32) return null;
  return u;
}
