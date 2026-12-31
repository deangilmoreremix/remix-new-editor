// src/lib/outreach/landingPage.js
//
// Video Outreach on the Video Pages designs (src/lib/landingPages, /p/<slug>): a campaign can be
// published onto any of the landing page designs. The page's video is then the campaign's
// personal player (/watch/<id>?embed=1: each contact's spoken greeting, their website behind
// the presenter) instead of one video file, and each contact's link carries both the page's
// tokens (firstname, company, role…) and the player's.

import { IMAGE_TOKEN_DEFS } from '../../components/personalize/tokenSchema.js';
import { FOCUS_SUFFIX, LUMINANCE_SUFFIX } from '../editor/personalize/perContact.js';

const WATCH_PATH = /^\/watch\/([A-Za-z0-9_-]{8,32})\/?$/;
// The exact personal-link parameters the campaign player reads (personalLink / personalVariables write them): the name and company tokens, the website, the job title, every image token
// the token schema lists (websiteShotUrl, logoUrl, ...; also by alias) and each image's crop focus (`<token>__f`) and brightness (`<token>__l`). An EXPLICIT list: a parameter that merely
// ends in `Url` (returnUrl, nextUrl, ...) is not one of them. `email` and the contact id `c` are handled by the callers, never listed here.
const PLAYER_TEXT_PARAMS = ['firstName', 'lastName', 'fullName', 'company', 'website', 'jobTitle'];
export const PLAYER_PARAM_NAMES = new Set([
  ...PLAYER_TEXT_PARAMS,
  ...IMAGE_TOKEN_DEFS.flatMap((d) => [d.key, ...(d.aliases || [])]).flatMap((k) => [k, `${k}${FOCUS_SUFFIX}`, `${k}${LUMINANCE_SUFFIX}`]),
]);
/** True when `name` is a link parameter the campaign player reads (and so one that may be forwarded to it). */
export const isPlayerParam = (name) => PLAYER_PARAM_NAMES.has(String(name));
// Query keys the page passes on to the player (the personal link's contact id and tokens).
const PASS = (k) => k === 'c' || k === 'email' || isPlayerParam(k);

/** The campaign id when a page's video URL is an outreach player on this site, else null. */
export function outreachCampaignId(videoUrl, origin = globalThis.location?.origin || '') {
  try {
    const u = new URL(String(videoUrl || ''));
    if (origin && u.origin !== origin) return null;
    return u.pathname.match(WATCH_PATH)?.[1] || null;
  } catch {
    return null;
  }
}

/** The personal player for this page view: /watch/<id>?embed=1 plus the contact's parameters. */
// `extra` is set by the page only after the SERVER said the viewer owns it (an owner preview: `consent=off`, `preview=1`); the address bar's own `preview` / `consent` are never passed on.
export function outreachPlayerSrc(videoUrl, search = globalThis.location?.search || '', origin = globalThis.location?.origin || '', extra = {}) {
  const id = outreachCampaignId(videoUrl, origin);
  if (!id) return null;
  const out = new URL(`/watch/${id}`, origin || 'https://invalid.local');
  out.searchParams.set('embed', '1');
  for (const [k, v] of new URLSearchParams(search)) if (PASS(k) && v) out.searchParams.set(k, v.slice(0, 2048));
  for (const k of ['consent', 'preview']) if (extra && typeof extra[k] === 'string' && /^[a-z0-9]{1,8}$/i.test(extra[k])) out.searchParams.set(k, extra[k]);
  return origin ? out.toString() : `${out.pathname}${out.search}`;
}

/**
 * A contact's link to the landing page: the player's personal link parameters (contact id,
 * tokens, website screenshot) plus the page's own lowercase tokens.
 */
/**
 * The researched tokens a page can read from a link today. `offer` is deliberately NOT here: a page's offer token is the sender's offer to that person, and the prospect's own advertised
 * promotion must never be shown as if the sender were making it. Product and service need a database change (they are not viewer-visible tokens).
 */
export const RESEARCH_PAGE_TOKENS = Object.freeze(['city', 'industry']);

export function landingLink(pageUrl, watchLink, contact = {}, research = {}) {
  const url = new URL(pageUrl);
  try { for (const [k, v] of new URL(watchLink).searchParams) url.searchParams.set(k, v); } catch { /* no player params */ }
  // The contact's own details win: a researched value only fills a token the contact record does not already carry.
  const own = { city: contact.city, industry: contact.industry };
  const researched = {}; for (const k of RESEARCH_PAGE_TOKENS) if (!String(own[k] ?? '').trim() && research?.[k]) researched[k] = research[k];
  const tokens = { firstname: contact.firstName, lastname: contact.lastName, company: contact.company, role: contact.jobTitle, ...researched };
  for (const [k, v] of Object.entries(tokens)) if (v && String(v).trim()) url.searchParams.set(k, String(v).trim().slice(0, 80));
  return url.toString();
}

/**
 * The campaign's copy of one of your own Video Pages pages: its whole config (design, sections,
 * words, buttons, forms) exactly as you made it. Nothing is added or rewritten; only the page's
 * video differs (the campaign player, set on the page row), and any {{firstname}}-style tokens
 * you wrote fill in from each contact's link.
 */
export function campaignPageConfig(config) {
  return JSON.parse(JSON.stringify(config && typeof config === 'object' ? config : {}));
}

/** Your own pages to choose from: the ones you made in Video Pages, not the copies campaigns made. */
export const ownPages = (rows) => (Array.isArray(rows) ? rows : []).filter((r) => r?.id && r?.source?.kind !== 'outreach');

/** A page row as a picker option: its id, title and when it was last edited. */
export const pageOption = (r) => ({ id: r.id, title: String(r.title || 'Untitled page').slice(0, 120), updatedAt: r.updated_at || r.created_at || null });
