// The sites whose pages a public page (/p, /watch, /v) may show in a frame. Pure and without imports: the edge functions that write
// those pages' headers use it too (netlify/edge-functions).

/** Booking sites whose pages may be embedded under the player (https only, exact host or subdomain). */
const CALENDAR_HOSTS = ['calendly.com', 'cal.com', 'tidycal.com', 'youcanbook.me', 'savvycal.com', 'calendar.google.com', 'calendar.app.google', 'zcal.co', 'chilipiper.com', 'acuityscheduling.com', 'outlook.office365.com', 'outlook.office.com'];
const HUBSPOT_MEETINGS = /^meetings(-[a-z0-9]+)?\.hubspot\.com$/;
/** Players of the video providers in enhance/embedProviders.js. */
const VIDEO_HOSTS = ['www.youtube-nocookie.com', 'www.youtube.com', 'player.vimeo.com', 'fast.wistia.net'];

export function isCalendarUrl(value) {
  let u;
  try { u = new URL(String(value || '').trim()); } catch { return false; }
  if (u.protocol !== 'https:' || u.username || u.password) return false;
  const host = u.hostname.toLowerCase();
  return HUBSPOT_MEETINGS.test(host) || CALENDAR_HOSTS.some((d) => host === d || host.endsWith(`.${d}`));
}

const FRAME_SRC = ['frame-src', "'self'", ...VIDEO_HOSTS.map((h) => `https://${h}`),
  ...CALENDAR_HOSTS.flatMap((h) => [`https://${h}`, `https://*.${h}`]), 'https://*.hubspot.com'].join(' ');

/**
 * The policy of a public page, from the one the site sends for every page. A frame on it may show only the sites above, wherever it goes
 * after that, and never SmartCut's editor: the page's author is not the person looking at it. `anywhere`: any site may embed the page.
 */
export function publicPagePolicy(policy, { anywhere = false } = {}) {
  const kept = String(policy ?? '').split(';').map((d) => d.trim())
    .filter((d) => d && !/^frame-src\b/i.test(d) && !(anywhere && /^frame-ancestors\b/i.test(d)));
  return [...kept, ...(anywhere ? ['frame-ancestors *'] : []), FRAME_SRC].join('; ');
}
