/**
 * Public video landing page: /p/<slug>  (embed: /p/<slug>?embed=1)
 *
 * No app shell, no sign-in. Personalized links:
 *   /p/<slug>?c=<contactId>             tokens come from that contact's saved fields
 *   /p/<slug>?firstname=Ann&company=Acme  tokens come from the URL
 * (a contact's saved fields win over the URL). Viewer events (view, play,
 * 25/50/75% watched, complete, CTA click, lead) are recorded against the page
 * and, for personal links, the contact.
 */
import '../../styles/video-page.css';
import {
  fetchPublicPage, fetchPageAvailability, fetchContactPage, recordPageEvent, recordPageHeat, recordPageInteraction, submitPageLead, isPageOwner, CONTACT_ID_RE,
} from '../lib/landingPages/client.js';
import { createHeatCollector } from '../lib/landingPages/heat.js';
import { createInteractionQueue } from '../lib/landingPages/interactive/interactionQueue.js';
import { visitSession } from '../lib/landingPages/visitSession.js';
import { clickEvent } from '../lib/landingPages/clickTracking.js';
import { renderLandingPage } from '../lib/landingPages/render.js';
import { tokensFromQuery, sanitizeConfig, fillTokens } from '../lib/landingPages/templates.js';
import { publicQualification } from '../lib/landingPages/enhance/formRules.js';
import { applyVariantToPuck, posterForVariant } from '../lib/landingPages/enhance/variants.js';
import { claimedSlug } from '../lib/landingPages/enhance/publishing.js';
import { filterHiddenSections } from '../lib/landingPages/editor/visibilityRules.js';
import { applyOfferWindows, hasOfferWindows, nextOfferBoundary } from '../lib/landingPages/enhance/offerWindow.js';
import { pageVideoId } from '../lib/landingPages/retargetLink.js';
import { assignVariant, abActive, applyPageVariant, applyPageVariantToEditor } from '../lib/landingPages/pageAbTest.js';
import { createAnalytics, consentMode } from '../lib/editor/publish/analyticsClient.js';

// VP-072: the page is given the questions only, so the scoring rules are never drawn or used on the public page.
const withPublicQualification = (c) => (c && c.qualification ? { ...c, qualification: publicQualification(c.qualification) } : c);

function message(container, title, text) {
  container.replaceChildren();
  const wrap = document.createElement('main');
  wrap.className = 'vp-message';
  const h1 = document.createElement('h1');
  h1.textContent = title;
  const p = document.createElement('p');
  p.textContent = text;
  wrap.append(h1, p);
  container.appendChild(wrap);
}

/**
 * @param {HTMLElement} container
 * @param {string} id
 * @param {object} deps (tests) { fetchPage, fetchTokens, recordEvent, submitLead }
 */
export async function mountVideoPage(container, id, deps = {}) {
  const params = new URLSearchParams(globalThis.location?.search || '');
  const embed = params.get('embed') === '1';
  document.documentElement.classList.add('vp-root');
  if (embed) document.documentElement.classList.add('vp-embed');
  message(container, 'Loading…', '');

  let page;
  try {
    page = await (deps.fetchPage || fetchPublicPage)(id);
  } catch (err) {
    message(container, 'Page unavailable', err?.message || 'Please try again later.');
    return null;
  }
  if (!page?.video_url) {
    // The database withholds a page that has not started or has expired (and an unpublished one). Ask it why, but
    // only the status and the owner's own fallback come back, never content.
    const why = await (deps.fetchAvailability || fetchPageAvailability)(id);
    if (why?.status === 'expired' && why.redirectUrl && !embed) {
      message(container, 'This page has ended', why.message || 'Taking you to the next page…');
      (deps.redirect || ((u) => globalThis.location.replace(u)))(why.redirectUrl);
      return null;
    }
    if (why?.status === 'expired') message(container, 'This page has ended', why.message || 'This page is no longer available.');
    else if (why?.status === 'scheduled') message(container, 'Not available yet', 'This page is not available right now. Please check back later.');
    else message(container, 'Page not found', 'This page was removed or is no longer shared.');
    return null;
  }

  // Custom link name (VP-105): a page opened by its id (or the name in another case) is shown at its claimed /p/<name> address. Only the
  // address bar changes; the id keeps working for every link already shared, and nothing is reloaded.
  const canonical = claimedSlug(page);
  if (canonical && id !== canonical) {
    try { (deps.replaceUrl || ((u) => globalThis.history?.replaceState?.(null, '', u)))(`/p/${encodeURIComponent(canonical)}${globalThis.location?.search || ''}${globalThis.location?.hash || ''}`); } catch { /* the address bar is cosmetic */ }
  }

  const rawContact = params.get('c');
  const contactId = rawContact && CONTACT_ID_RE.test(rawContact) ? rawContact : null;
  const fromUrl = tokensFromQuery(globalThis.location?.search || '');
  // The contact's tokens and its approved variant (server `contact` action: allow-listed fields only, never other contacts' data).
  let contactVariant = null; let fromContact = {}; let linkHeld = false;
  // `?preview=1` on a personal link (opened from the Outreach review table) is decided by the page server, never by the address: the owner check comes FIRST so a held link's
  // own variant can be read for the owner (the contact read then carries the owner's sign-in); anyone else is read exactly like any visitor.
  const wantsPreview = !!contactId && params.get('preview') === '1';
  const previewOwner = wantsPreview ? !!(await (deps.isOwner || isPageOwner)(page.id)) : false;
  if (contactId) {
    if (deps.fetchTokens) fromContact = await deps.fetchTokens(page.id, contactId);
    else { const r = await (deps.fetchContactPage || fetchContactPage)(page.id, contactId, ...(previewOwner ? [{ preview: true }] : [])); fromContact = r.tokens; contactVariant = r.variant; linkHeld = r.held === true; }
  }
  // A turned-off link (the server says so) shows the generic page: the name, company and background carried in its own address are ignored too.
  const tokens = linkHeld ? { ...fromContact } : { ...fromUrl, ...fromContact };

  // The tab title never shows a raw {{token}}: it is filled from this link's own values (or the fallback), else left out.
  document.title = fillTokens(page.title || '', tokens).replace(/\{\{|\}\}/g, '') || 'Video';
  // Same consent rules as the /watch analytics: with Do-Not-Track, Global Privacy Control or consent=off nothing is recorded; with an
  // essential-only choice events are counted but not tied to the contact. The page itself still personalizes and the lead form still works.
  const baseConsent = (deps.consent || consentMode)();
  // The page's own signed-in owner looking at the live page is not a visitor: nothing is recorded (like consent=off). Visitors with no
  // sign-in never make this request.
  // `?preview=1` (a personal link opened from the Outreach review table) is honoured ONLY when the server says the signed-in viewer owns this page; the address alone
  // never decides it, so a visitor who adds it is counted like any other. A preview records nothing and submits nothing (see onLead).
  const isOwnerNow = wantsPreview ? previewOwner : (baseConsent !== 'off' ? !!(await (deps.isOwner || isPageOwner)(page.id)) : false);
  const previewing = wantsPreview && isOwnerNow;
  // What the embedded outreach player is given, for the editable page and the plain one alike: an owner preview (server-verified) switches its recording and submitting off; a turned-off link drops the
  // personalization in the address and keeps only its own contact id.
  const playerExtras = { ...(previewing ? { playerParams: { consent: 'off', preview: '1' } } : {}), ...(linkHeld ? { playerSearch: `?c=${contactId}` } : {}) };
  const ownerLooking = baseConsent !== 'off' && isOwnerNow;
  const consent = ownerLooking || previewing ? 'off' : baseConsent;
  const trackContact = consent === 'full' ? contactId : null;
  const isEmbed = /(?:^|[?&])embed=1(?:&|$)/.test(globalThis.location?.search || '');
  // The per-visit counters (the owner's headline numbers) also go to the stored visit events, once per kind per page load.
  const VISIT_KINDS = ['view', 'play', 'progress_25', 'progress_50', 'progress_75', 'complete'];
  const sentVisit = new Set();
  // An embedded video's events say which player they came from (component id `embed-youtube`), so the dashboard can report per player.
  const playerId = (prov) => (['youtube', 'vimeo', 'wistia'].includes(prov?.provider) ? { componentId: `embed-${prov.provider}` } : {});
  const track = (kind, prov) => {
    if (consent === 'off') return undefined;
    if (VISIT_KINDS.includes(kind) && !isEmbed && !sentVisit.has(kind)) { sentVisit.add(kind); interactions.push({ kind, ...playerId(prov) }, { now: true }); }  // these are at most six small events a visit, sent at once: a quick reload or close never loses one (the player will not send it again)
    return (deps.recordEvent || recordPageEvent)(page.id, { kind, contactId: trackContact });
  };
  // The page's video is also a published video: its plays, watch time and retention go to the video analytics that Analytics, Heatmaps
  // and Retarget read (only for pages whose video was linked when the page was made).
  const videoId = pageVideoId(page);
  const analytics = videoId && !ownerLooking && !previewing ? (deps.analytics || createAnalytics({ videoId, contactId })) : null;
  // A/B test of the headline and button text: a stable version per visitor; only the version letter is counted.
  const cfg = sanitizeConfig(page.config);
  const ab = cfg.abTest;
  let variant = 'A';
  if (abActive(ab) && consent !== 'off') {
    try { variant = deps.variant || assignVariant(page.id, { storage: consent === 'full' ? globalThis.localStorage : globalThis.sessionStorage }); } catch { variant = 'A'; }
  }
  const abKind = (what) => (abActive(ab) && consent !== 'off' ? `ab_${what}_${variant === 'B' ? 'b' : 'a'}` : null);
  // Interactive-video cue events (shown, clicked, seek, form step): counters and ids only, batched. Off with consent=off; contact only with full consent.
  // One id per browser visit (kept in sessionStorage, so a reload is the same visitor): random, no cookie, no fingerprint, never tied to a person.
  const interactionSession = consent === 'off' ? '' : visitSession(page.id); // Do Not Track / consent=off: no id is even created
  const interactions = createInteractionQueue({ send: (events) => (deps.recordInteraction || recordPageInteraction)(page.id, { session: interactionSession, events, contactId: trackContact }) });
  globalThis.addEventListener?.('pagehide', () => interactions.flush());
  // A calendar link is a booking click, a hosted-checkout link a purchase click, any other page button a button click (each stored on its own).
  if (consent !== 'off' && !isEmbed) {
    container.addEventListener('click', (e) => {
      const a = e.target?.closest?.('a[href]');
      const ev = a ? clickEvent(a, container, globalThis.location?.href) : null;
      if (ev) interactions.push(ev, { now: true });
    }, true);
  }
  const handlers = {
    // An embedded video's watched stretch / jump arrive as ('embed_watch' | 'embed_seek', { from, to, provider }); they are stored as `watch` / `seek` rows.
    onInteraction: (ev, opts) => {
      if (consent === 'off' || /(?:^|[?&])embed=1(?:&|$)/.test(globalThis.location?.search || '')) return;
      if (typeof ev === 'string') { if (ev === 'embed_watch' || ev === 'embed_seek') interactions.push({ kind: ev === 'embed_watch' ? 'watch' : 'seek', from: opts?.from, to: opts?.to, ...playerId(opts) }); return; }
      interactions.push(ev, opts);
    },
    onPlayerChange: (state) => analytics?.onPlayerChange(state),
    onPlay: (prov) => track('play', prov),
    onProgress: (kind, prov) => track(kind, prov),
    onComplete: (prov) => track('complete', prov),
    onCta: () => { track('cta_click'); const k = abKind('cta'); if (k) track(k); },
    onFormStart: () => track('form_start'),
    onLike: () => track('like'),
    onLead: async (data, meta = {}) => {
      if (previewing) return { error: 'This is a preview: nothing was submitted.', stored: false };
      const res = await (deps.submitLead || submitPageLead)({ pageId: page.id, contactId, session: interactionSession, data, kind: meta.kind, ...(typeof meta.hp === 'string' ? { hp: meta.hp } : {}), ...(typeof meta.consent === 'boolean' ? { consent: meta.consent } : {}) });
      // form_submit is counted only after the server stored the lead; the 'lead' event itself is written server-side.
      if (!res?.error && res?.stored) { track('form_submit'); }  // the 'lead' count is written by lead-capture (service role); anon can no longer send it
      return res;
    },
  };
  // Heat samples (clicks, scroll depth, watched seconds) for the owner's heat maps. Embeds and previews are skipped.
  const startHeat = () => {
    if (deps.noHeat || consent === 'off' || /(?:^|[?&])embed=1(?:&|$)/.test(globalThis.location?.search || '')) return;
    const session = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 12)}`.slice(0, 24).padEnd(8, '0');
    createHeatCollector({ send: (events) => (deps.recordHeat || recordPageHeat)(page.id, { session, events, contactId: trackContact }) });
  };
  const abView = () => { const k = abKind('view'); if (k) track(k); };
  if (cfg.editor) {
    // Editable page: same video, tokens and tracking, rendered by the responsive component library.
    const { mountEditablePage } = await import('../lib/landingPages/editor/mount.jsx');
    container.replaceChildren();
    const host = document.createElement('div');
    container.appendChild(host);
    // The contact's approved variant, then the A/B version, then the offer windows (an offer that ended after publishing stops showing).
    const withVariant = contactVariant ? applyVariantToPuck(cfg.editor, contactVariant).data : cfg.editor;
    // A personal link: the contact's own tokens or approved variant came back (a turned-off link comes back empty and counts as the generic page).
    const personalLink = !!contactId && (Object.keys(fromContact || {}).length > 0 || !!contactVariant);
    // Sections the visitor must not see (personal-link, personal-value and date rules) are taken out before drawing; device rules are CSS.
    const dataAt = (now) => filterHiddenSections(applyOfferWindows(applyPageVariantToEditor(withVariant, ab, variant), now), { tokens, personalLink, now });
    // A prospect's own video never wears the page's picture for the page's own video.
    const shownPage = contactVariant ? { ...page, poster_url: posterForVariant(page.poster_url, contactVariant), ...(contactVariant.poster ? { variantPoster: contactVariant.poster } : {}) } : page;
    let current = mountEditablePage(host, { page: shownPage, data: dataAt(Date.now()), tokens, handlers, personalLink, ...playerExtras });
    let timer = null;
    // A page left open across the start or end of an offer is mounted again once at that moment.
    const arm = () => {
      if (!hasOfferWindows(withVariant)) return;
      const wait = nextOfferBoundary(withVariant, Date.now()) - Date.now();
      if (!Number.isFinite(wait) || wait > 2 ** 31 - 1) return;
      timer = setTimeout(() => { try { current.destroy(); current = mountEditablePage(host, { page: shownPage, data: dataAt(Date.now()), tokens, handlers, personalLink, ...playerExtras }); } catch { /* keep the page as it is */ } arm(); }, wait + 500);
    };
    arm();
    const view = { destroy: () => { clearTimeout(timer); current.destroy(); } };
    track('view');
    abView();
    startHeat();
    return view;
  }
  const view = renderLandingPage({ page: { ...page, ...(contactVariant ? { poster_url: contactVariant.poster || posterForVariant(page.poster_url, contactVariant) } : {}), config: withPublicQualification(applyPageVariant(cfg, ab, variant)) }, tokens, handlers, ...playerExtras });

  container.replaceChildren(view.root);
  track('view');
  abView();
  startHeat();
  return view;
}
