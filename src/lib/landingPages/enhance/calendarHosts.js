/** Standalone (no imports) so Outreach and the page code use the same booking-site rule. */
/** Booking sites whose pages may be embedded under the player (https only, exact host or subdomain). */
export const CALENDAR_HOSTS = ['calendly.com', 'cal.com', 'tidycal.com', 'youcanbook.me', 'savvycal.com', 'calendar.google.com', 'calendar.app.google', 'zcal.co', 'chilipiper.com', 'acuityscheduling.com', 'outlook.office365.com', 'outlook.office.com'];
export const HUBSPOT_MEETINGS = /^meetings(-[a-z0-9]+)?\.hubspot\.com$/;

export function isCalendarUrl(value) {
  let u;
  // A control character or space anywhere is refused before parsing: new URL() would silently drop a newline and accept the link.
  if ([...String(value || '').trim()].some((ch) => ch.charCodeAt(0) <= 32 || ch.charCodeAt(0) === 127)) return false;
  try { u = new URL(String(value || '').trim()); } catch { return false; }
  if (u.protocol !== 'https:' || u.username || u.password) return false;
  const host = u.hostname.toLowerCase();
  return HUBSPOT_MEETINGS.test(host) || CALENDAR_HOSTS.some((d) => host === d || host.endsWith(`.${d}`));
}

