// Analytics tab, headline numbers (VP-091..095): every figure is counted from what the server STORED, never estimated.
//   views, unique visitors (distinct stored visit sessions), plays, completed, completion rate, button clicks, leads, lead conversion rate.
// A dash means "nothing to count it from" (no stored visits, the events table not set up, or no sign-in), never a made-up zero rate.
// Booking and purchase CLICKS are interest and are shown apart from button clicks. Bookings and sales are not counted until a connected
// calendar or checkout confirms them, and no integration is connected here.
import { performanceSummary, playerReport, funnel } from '../../lib/landingPages/enhance/analyticsModel.js';
import { createTip } from '../../lib/landingPages/tip.js';

const DASH = '–';
/** Which help text belongs to which headline card. */
const CARD_TIPS = { Views: 'statViews', 'Unique visitors': 'statUnique', Plays: 'statPlays', Completed: 'statCompleted', 'Completion rate': 'statCompletion', 'Button clicks': 'statClicks', Leads: 'statLeads', 'Lead conversion rate': 'statLeadRate', 'People (personal links)': 'statPeople' };

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

const pct = (v) => (v === null || v === undefined ? DASH : `${v}%`);
const rateOf = (n, d) => (d > 0 ? Math.round((n / d) * 1000) / 10 : null);

/**
 * The numbers the tab shows. Pure.
 * @param {{ available: boolean, rows: object[] }} events   the page's stored visit events
 * @param {{ leads: number|null, people: number|null, likes?: number|null }} extra  stored lead rows in the same window (null = could not be read) and people with a personal link
 */
export function performanceCards(events, extra = {}) {
  const has = !!events?.available;
  const s = has ? performanceSummary(events.rows) : null;
  const count = (v) => (v === null || v === undefined ? DASH : String(v));
  // Lead conversion = leads / visits. A lead is the server-only `lead` visit event that lead-capture writes AFTER the lead row was stored (never a
  // browser-sent event); only when the visit events are unavailable does the count fall back to the stored lead rows.
  const leads = s ? s.leads : (extra.leads ?? null);
  const conv = s && leads !== null ? rateOf(leads, s.uniqueVisitors) : null;
  const cards = [
    ['Views', s ? count(s.pageViews) : DASH],
    ['Unique visitors', s ? count(s.uniqueVisitors) : DASH],
    ['Plays', s ? count(s.videoPlays) : DASH],
    ['Completed', s ? count(s.completes) : DASH],
    ['Completion rate', s ? pct(s.completionRate) : DASH],
    ['Button clicks', s ? count(s.ctaClicks) : DASH],
    ['Leads', leads === null ? DASH : String(leads)],
    ['Lead conversion rate', pct(conv)],
    ['People (personal links)', count(extra.people ?? null)],
  ];
  const clicks = s ? [['Button clicks', s.ctaClicks], ['Booking link clicks', s.bookingClicks], ['Purchase link clicks', s.purchaseClicks]] : [];
  const milestones = s ? [...s.milestones.map((m) => [m.percent === 100 ? 'Finished (100%)' : `${m.percent}%`, m.sessions]) ] : [];
  // Per player (video file, YouTube, Vimeo, Wistia): plays and milestones; "Unavailable" when a played video never reported its position.
  const players = has ? playerReport(events.rows).map((p) => [p.label, p.milestones ? `${p.plays} play${p.plays === 1 ? '' : 's'} · ${p.milestones.map((m) => `${m.percent === 100 ? 'end' : `${m.percent}%`} ${m.sessions}`).join(' · ')}` : `${p.plays} play${p.plays === 1 ? '' : 's'} · progress unavailable (this player did not report where it was)`]) : [];
  const steps = has ? funnel(events.rows).steps.map((x) => [x.label, `${x.sessions}${x.rateOfFirst === null ? '' : ` (${x.rateOfFirst}%)`}`]) : [];
  return { summary: s, cards, clicks, milestones, players, steps, available: has };
}

function table(caption, rows, head, tipId) {
  const t = el('table', 'w-full text-sm');
  const cap = el('caption', 'text-left text-[11px] uppercase tracking-wide text-secondary pb-1', caption);
  if (tipId) cap.appendChild(createTip(tipId));
  t.appendChild(cap);
  const thead = el('thead');
  const hr = el('tr', 'text-left text-[11px] uppercase tracking-wide text-secondary');
  head.forEach((h) => hr.appendChild(el('th', 'px-2 py-1 font-bold', h)));
  thead.appendChild(hr);
  const tbody = el('tbody');
  rows.forEach(([k, v]) => { const tr = el('tr', 'border-t border-white/5'); tr.append(el('td', 'px-2 py-1', k), el('td', 'px-2 py-1 font-bold', String(v))); tbody.appendChild(tr); });
  t.append(thead, tbody);
  const wrap = el('div', 'rounded-xl border border-white/10 bg-panel-bg p-3 overflow-x-auto');
  wrap.appendChild(t);
  return wrap;
}

/** @returns {HTMLElement} the cards, the clicks table, the milestones table and the honesty note */
export function performancePanel({ events, extra, published = true }) {
  const m = performanceCards(events, extra);
  const root = el('div', 'flex flex-col gap-4');
  const grid = el('div', 'grid gap-3 grid-cols-2 md:grid-cols-4 lg:grid-cols-5');
  m.cards.forEach(([k, v]) => {
    const c = el('div', 'rounded-xl border border-white/10 bg-panel-bg p-4');
    const lab = el('div', 'text-[11px] uppercase tracking-wide text-secondary', k);
    if (CARD_TIPS[k]) lab.appendChild(createTip(CARD_TIPS[k]));
    c.append(lab, el('div', 'text-2xl font-black', v));
    grid.appendChild(c);
  });
  root.appendChild(grid);
  if (m.available) {
    const two = el('div', 'grid gap-3 md:grid-cols-2');
    two.append(table('Clicks by kind', m.clicks, ['Kind', 'Clicks'], 'statBookingPurchase'), table('Video milestones', m.milestones, ['Reached', 'Visits']));
    root.appendChild(two);
    const more = el('div', 'grid gap-3 md:grid-cols-2');
    more.appendChild(table('Visit funnel (visits that viewed the page)', m.steps, ['Step', 'Visits'], null));
    if (m.players.length) more.appendChild(table('Video by player', m.players, ['Player', 'Plays and milestones (visits)'], null));
    root.appendChild(more);
  } else {
    root.appendChild(el('p', 'text-xs text-secondary', 'Visit counts are not available yet (sign in, or the visit events are not set up). Nothing is estimated.'));
  }
  root.appendChild(el('p', 'text-xs text-secondary', 'A unique visitor is one visit (a random id the browser keeps for that visit; it is not a person). Booking and purchase clicks show interest only: appointments and sales are not counted until a connected calendar or checkout confirms them.'));
  if (!published) root.appendChild(el('p', 'text-xs text-secondary', 'Publish the page to start collecting views.'));
  return root;
}
