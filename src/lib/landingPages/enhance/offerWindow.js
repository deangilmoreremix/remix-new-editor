/**
 * An offer's validity window, carried in the saved page config and decided when the page is DRAWN (not when it was published).
 *
 * The page keeps the dates the business itself published, in a few plain props on the components an approved offer is written to:
 *
 *   CtaBar        offerFrom, offerUntil                 the banner text is the offer; the button stays
 *   Countdown     offerFrom (and endsAt, its real end)  no countdown without a real end date
 *   PackagesCard  offerFrom (and offerEndsAt)           the offer clock
 *   ProfileCards  items[].validFrom / validUntil / offerMeta   offer cards; a product or service card's offer badge
 *
 * `applyOfferWindows(data, now)` runs on the server for every request of /p/<slug> (so an ended or not-yet-started offer's words are not even in the
 * HTML) and again in the browser after the page is shown and on a timer (so a page that was cached, left open or restored from the back button never keeps
 * an offer that has ended). An ended or future offer is removed from the data; the rest of the page, and the sender's own button, stay as they are.
 * Dates are the business's own: nothing here ever invents or shifts one. A window with no end never expires.
 */

const isComponent = (x) => x && typeof x === 'object' && typeof x.type === 'string' && x.props && typeof x.props === 'object';
const isSlot = (v) => Array.isArray(v) && v.length > 0 && v.every(isComponent);
const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** A calendar date (YYYY-MM-DD) or a full date-time, as a start / end instant. A date alone starts at 00:00 and ends at 23:59:59 UTC of that day. '' / invalid gives NaN. */
export function windowInstant(v, edge) {
  const s = String(v ?? '').trim();
  if (!s) return NaN;
  if (DAY.test(s)) return Date.parse(`${s}T${edge === 'end' ? '23:59:59.999' : '00:00:00.000'}Z`);
  return Date.parse(s);
}

/** 'upcoming' (not started), 'ended' (the end has passed), 'live' (inside the window, or no usable dates). */
export function windowState(from, until, now = Date.now()) {
  const a = windowInstant(from, 'start');
  const b = windowInstant(until, 'end');
  if (Number.isFinite(b) && b < now) return 'ended';
  if (Number.isFinite(a) && a > now) return 'upcoming';
  return 'live';
}

const WINDOWED = new Set(['CtaBar', 'Countdown', 'PackagesCard', 'ProfileCards', 'Hero']);
const featOf = (p) => (p && p.featuredFilled && typeof p.featuredFilled === 'object' && (p.featuredFilled.offerFrom || p.featuredFilled.offerUntil) ? p.featuredFilled : null);

/** Does the page data carry any offer window at all (so the browser needs to watch the clock)? */
export function hasOfferWindows(data) {
  let found = false;
  const walk = (list) => (Array.isArray(list) ? list : []).forEach((c) => {
    if (!isComponent(c) || found) return;
    const p = c.props;
    if (c.type === 'CtaBar' && (p.offerFrom || p.offerUntil)) found = true;
    else if (c.type === 'Countdown' && (p.offerFrom || p.endsAt)) found = true;
    else if (c.type === 'PackagesCard' && (p.offerFrom || p.offerEndsAt)) found = true;
    else if (c.type === 'Hero' && featOf(p)) found = true;
    else if (c.type === 'ProfileCards' && Array.isArray(p.items) && p.items.some((i) => i && (i.validFrom || i.validUntil))) found = true;
    Object.values(p).forEach((v) => { if (isSlot(v)) walk(v); });
  });
  walk(data?.content);
  if (data?.zones && typeof data.zones === 'object') Object.values(data.zones).forEach((v) => walk(v));
  return found;
}

const dropWindow = (props, keys) => { const out = { ...props }; keys.forEach((k) => { delete out[k]; }); return out; };

/** One component after the clock is applied: the component, a changed copy, or null when it must not be drawn at all. */
function resolve(c, now) {
  if (!WINDOWED.has(c.type)) return c;
  const p = c.props;
  if (c.type === 'Hero') {
    const f = featOf(p);   // the featured item's offer badge on the hero: the price stays, the offer words go once it has ended (or before it starts)
    if (!f || windowState(f.offerFrom, f.offerUntil, now) === 'live') return c;
    return { ...c, props: { ...p, chip: String(f.chipBase || '') } };
  }
  if (c.type === 'CtaBar') {
    if (!p.offerFrom && !p.offerUntil) return c;
    const st = windowState(p.offerFrom, p.offerUntil, now);
    // Ended or not started: the button bar stays (it is the sender's own button) but the offer words go.
    return st === 'live' ? c : { ...c, props: { ...dropWindow(p, ['offerFrom', 'offerUntil']), text: '' } };
  }
  if (c.type === 'Countdown') {
    if (p.offerFrom && windowState(p.offerFrom, '', now) === 'upcoming') return null;   // the offer has not started: no clock yet
    return c;   // an ended clock draws its own "This offer has ended" (Countdown component)
  }
  if (c.type === 'PackagesCard') {
    const st = p.offerFrom || p.offerEndsAt ? windowState(p.offerFrom, p.offerEndsAt, now) : 'live';
    return st === 'live' ? c : { ...c, props: { ...dropWindow(p, ['offerFrom']), offerEndsAt: '', offerLabel: '' } };   // plans stay; the offer clock goes
  }
  // ProfileCards: offer cards that are not live are removed; a badge that is not live is removed from its card.
  if (!Array.isArray(p.items) || !p.items.some((i) => i && (i.validFrom || i.validUntil || i.offerMeta))) return c;
  const items = [];
  p.items.forEach((i) => {
    if (!i || typeof i !== 'object') return;
    const windowed = !!(i.validFrom || i.validUntil);
    const live = !windowed || windowState(i.validFrom, i.validUntil, now) === 'live';
    if (p.role === 'offers') { if (live) items.push(i); return; }
    items.push(live ? i : dropWindow(i, ['offerMeta', 'validFrom', 'validUntil']));
  });
  if (p.role === 'offers' && !items.length) return null;
  return { ...c, props: { ...p, items } };
}

/**
 * A COPY of the Puck data with every offer that is not live at `now` taken out (see the header). Idempotent; never throws; data without windows is returned as is.
 */
export function applyOfferWindows(data, now = Date.now()) {
  if (!data || typeof data !== 'object' || !hasOfferWindows(data)) return data;
  const clean = (list) => list.map((c) => {
    if (!isComponent(c)) return c;
    const r = resolve(c, now);
    if (!r) return null;
    const props = {};
    let changed = r !== c;
    for (const [k, v] of Object.entries(r.props)) { if (isSlot(v)) { props[k] = clean(v); changed = true; } else props[k] = v; }
    return changed ? { ...r, props } : r;
  }).filter(Boolean);
  const out = { ...data };
  if (Array.isArray(data.content)) out.content = clean(data.content);
  if (data.zones && typeof data.zones === 'object') {
    out.zones = Object.fromEntries(Object.entries(data.zones).map(([k, v]) => [k, Array.isArray(v) ? clean(v) : v]));
  }
  return out;
}

/** The next moment (ms since the epoch, after `now`) at which any window on the page starts or ends, or Infinity. Lets the browser wake exactly then. */
export function nextOfferBoundary(data, now = Date.now()) {
  let best = Infinity;
  const take = (t) => { if (Number.isFinite(t) && t > now && t < best) best = t; };
  const win = (from, until) => { take(windowInstant(from, 'start')); const e = windowInstant(until, 'end'); take(Number.isFinite(e) ? e + 1 : NaN); };
  const walk = (list) => (Array.isArray(list) ? list : []).forEach((c) => {
    if (!isComponent(c)) return;
    const p = c.props;
    if (c.type === 'CtaBar') win(p.offerFrom, p.offerUntil);
    else if (c.type === 'Countdown') win(p.offerFrom, '');
    else if (c.type === 'Hero' && featOf(p)) win(p.featuredFilled.offerFrom, p.featuredFilled.offerUntil);
    else if (c.type === 'PackagesCard') win(p.offerFrom, p.offerEndsAt);
    else if (c.type === 'ProfileCards' && Array.isArray(p.items)) p.items.forEach((i) => { if (i) win(i.validFrom, i.validUntil); });
    Object.values(p).forEach((v) => { if (isSlot(v)) walk(v); });
  });
  walk(data?.content);
  if (data?.zones && typeof data.zones === 'object') Object.values(data.zones).forEach((v) => walk(v));
  return best;
}
