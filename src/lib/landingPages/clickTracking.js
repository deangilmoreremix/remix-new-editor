/**
 * Which stored event a click on the public page is (VP-091/092). Pure: it reads the link and its place on the page, nothing else.
 *   - a calendar link            -> `booking_click`   (interest in a booking, never a booking)
 *   - a hosted-checkout link     -> `cta_click` whose component id starts with `purchase-` (interest in a purchase, never a sale)
 *   - any other page button      -> `cta_click` with `button-<n>` (n = its position among the page's buttons, never its text)
 * A booking or purchase click is never also a plain button click. The video's own timed button is `cta_click` `video-button`; the end-of-video / cue boxes report as cue clicks instead.
 */
import { CHECKOUT_HOSTS } from './enhance/checkoutHosts.js';
import { PURCHASE_PREFIX } from './enhance/analyticsModel.js';

const BOOKING_HOST = /(^|\.)(calendly\.com|cal\.com|savvycal\.com|tidycal\.com|youcanbook\.me|acuityscheduling\.com|meetings\.hubspot\.com)$/i;
const CUE_BUTTON = '.pk-video-cta, .pk-cuebox-cta';
const VIEWER_BUTTON = '.pk-video-cta'; // the video slot's own timed button: nothing else reports it, so it is stored here as a button click
const isCheckoutHost = (host) => CHECKOUT_HOSTS.some((h) => host === h || host.endsWith(`.${h}`));

/** 'booking' for a calendar link, 'purchase' for a hosted-checkout link, '' for anything else. */
export function linkKind(href, base = 'https://x.invalid/') {
  let host = '';
  try { host = new URL(href, base).hostname.toLowerCase(); } catch { return ''; }
  return host && BOOKING_HOST.test(host) ? 'booking' : host && isCheckoutHost(host) ? 'purchase' : '';
}

/** @returns {{ kind: string, componentId: string }|null} the event to store for a click on `anchor` (an `<a href>` inside `root`), or null */
export function clickEvent(anchor, root, base) {
  if (!anchor || !root?.querySelectorAll) return null;
  const href = anchor.getAttribute?.('href');
  if (!href) return null;
  const links = [...root.querySelectorAll('a[href]')];
  const place = Math.max(1, links.indexOf(anchor) + 1);
  const lk = linkKind(href, base);
  if (lk === 'booking') return { kind: 'booking_click', componentId: `booking-${place}` };
  if (lk === 'purchase') return { kind: 'cta_click', componentId: `${PURCHASE_PREFIX}${place}` };
  if (anchor.matches?.(`a${VIEWER_BUTTON}`)) return { kind: 'cta_click', componentId: 'video-button' };
  if (anchor.matches?.('a.pk-btn') && !anchor.matches(CUE_BUTTON)) {
    const n = [...root.querySelectorAll('a.pk-btn')].filter((a) => !a.matches(CUE_BUTTON)).indexOf(anchor) + 1;
    if (n > 0) return { kind: 'cta_click', componentId: `button-${n}` };
  }
  return null;
}
