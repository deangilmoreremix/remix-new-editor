/** The notification categories shown in the center (the `category` column). `all` is a view, not a stored value. */
export const CATEGORIES = Object.freeze([
  ['leads', 'Leads'], ['hot_prospects', 'Hot prospects'], ['video_engagement', 'Video engagement'], ['personalization', 'Personalization'],
  ['video_production', 'Video production'], ['image_production', 'Image production'], ['social', 'Social publishing'], ['email_outreach', 'Email outreach'],
  ['analytics', 'Analytics'], ['workflows', 'Workflows'], ['account', 'Account activity'], ['system', 'System alerts'],
]);
export const CATEGORY_LABEL = Object.freeze(Object.fromEntries(CATEGORIES));
export const PRIORITIES = Object.freeze(['low', 'normal', 'high', 'urgent']);

/** Sound / vibration kind for an event. */
export function kindFor({ type = '', category = '', priority = 'normal' } = {}) {
  if (priority === 'urgent' || priority === 'high' && category === 'hot_prospects') return 'priority';
  if (type === 'new_lead' || category === 'leads') return 'lead';
  if (/\.(failed|error)$/.test(type) || /_failed$/.test(type) || type === 'post_failed') return 'error';
  if (/\.(completed|ready|published)$/.test(type) || type === 'post_published') return 'complete';
  return 'default';
}
