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
  fetchPublicPage, fetchPageAvailability, fetchContactPage, recordPageEvent, recordPageHeat, recordPageInteraction, submitPageLead, CONTACT_ID_RE,
} from '../lib/landingPages/client.js';
import { createHeatCollector } from '../lib/landingPages/heat.js';
import { createInteractionQueue } from '../lib/landingPages/interactive/interactionQueue.js';
import { renderLandingPage } from '../lib/landingPages/render.js';
import { tokensFromQuery, sanitizeConfig } from '../lib/landingPages/templates.js';
import { applyVariantToPuck } from '../lib/landingPages/enhance/variants.js';
import { applyOfferWindows, hasOfferWindows, nextOfferBoundary } from '../lib/landingPages/enhance/offerWindow.js';
import { pageVideoId } from '../lib/landingPages/retargetLink.js';
import { assignVariant, abActive, applyPageVariant, applyPageVariantToEditor } from '../lib/landingPages/pageAbTest.js';
import { createAnalytics, consentMode } from '../lib/editor/publish/analyticsClient.js';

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

  const rawContact = params.get('c');
  const contactId = rawContact && CONTACT_ID_RE.test(rawContact) ? rawContact : null;
  const fromUrl = tokensFromQuery(globalThis.location?.search || '');
  // The contact's tokens and its approved variant (server `contact` action: allow-listed fields only, never other contacts' data).
  let contactVariant = null; let fromContact = {};
  if (contactId) {
    if (deps.fetchTokens) fromContact = await deps.fetchTokens(page.id, contactId);
    else { const r = await (deps.fetchContactPage || fetchContactPage)(page.id, contactId); fromContact = r.tokens; contactVariant = r.variant; }
  }
  const tokens = { ...fromUrl, ...fromContact };

  document.title = page.title || 'Video';
  // Same consent rules as the /watch analytics: with Do-Not-Track, Global Privacy Control or consent=off nothing is recorded; with an
  // essential-only choice events are counted but not tied to the contact. The page itself still personalizes and the lead form still works.
  const consent = (deps.consent || consentMode)();
  const trackContact = consent === 'full' ? contactId : null;
  const track = (kind) => (consent === 'off' ? undefined : (deps.recordEvent || recordPageEvent)(page.id, { kind, contactId: trackContact }));
  // The page's video is also a published video: its plays, watch time and retention go to the video analytics that Analytics, Heatmaps
  // and Retarget read (only for pages whose video was linked when the page was made).
  const videoId = pageVideoId(page);
  const analytics = videoId ? (deps.analytics || createAnalytics({ videoId, contactId })) : null;
  // A/B test of the headline and button text: a stable version per visitor; only the version letter is counted.
  const cfg = sanitizeConfig(page.config);
  const ab = cfg.abTest;
  let variant = 'A';
  if (abActive(ab) && consent !== 'off') {
    try { variant = deps.variant || assignVariant(page.id, { storage: consent === 'full' ? globalThis.localStorage : globalThis.sessionStorage }); } catch { variant = 'A'; }
  }
  const abKind = (what) => (abActive(ab) && consent !== 'off' ? `ab_${what}_${variant === 'B' ? 'b' : 'a'}` : null);
  // Interactive-video cue events (shown, clicked, seek, form step): counters and ids only, batched. Off with consent=off; contact only with full consent.
  const interactionSession = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 12)}`.slice(0, 24).padEnd(8, '0');
  const interactions = createInteractionQueue({ send: (events) => (deps.recordInteraction || recordPageInteraction)(page.id, { session: interactionSession, events, contactId: trackContact }) });
  globalThis.addEventListener?.('pagehide', () => interactions.flush());
  const handlers = {
    onInteraction: (ev, opts) => { if (consent !== 'off' && !/(?:^|[?&])embed=1(?:&|$)/.test(globalThis.location?.search || '')) interactions.push(ev, opts); },
    onPlayerChange: (state) => analytics?.onPlayerChange(state),
    onPlay: () => track('play'),
    onProgress: (kind) => track(kind),
    onComplete: () => track('complete'),
    onCta: () => { track('cta_click'); const k = abKind('cta'); if (k) track(k); },
    onFormStart: () => track('form_start'),
    onLike: () => track('like'),
    onLead: async (data, meta = {}) => {
      const res = await (deps.submitLead || submitPageLead)({ pageId: page.id, contactId, data, kind: meta.kind });
      if (!res?.error) { track('lead'); track('form_submit'); }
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
    const dataAt = (now) => applyOfferWindows(applyPageVariantToEditor(withVariant, ab, variant), now);
    let current = mountEditablePage(host, { page, data: dataAt(Date.now()), tokens, handlers });
    let timer = null;
    // A page left open across the start or end of an offer is mounted again once at that moment.
    const arm = () => {
      if (!hasOfferWindows(withVariant)) return;
      const wait = nextOfferBoundary(withVariant, Date.now()) - Date.now();
      if (!Number.isFinite(wait) || wait > 2 ** 31 - 1) return;
      timer = setTimeout(() => { try { current.destroy(); current = mountEditablePage(host, { page, data: dataAt(Date.now()), tokens, handlers }); } catch { /* keep the page as it is */ } arm(); }, wait + 500);
    };
    arm();
    const view = { destroy: () => { clearTimeout(timer); current.destroy(); } };
    track('view');
    abView();
    startHeat();
    return view;
  }
  const view = renderLandingPage({ page: { ...page, config: applyPageVariant(cfg, ab, variant) }, tokens, handlers });

  container.replaceChildren(view.root);
  track('view');
  abView();
  startHeat();
  return view;
}
