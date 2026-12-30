// SmartReports: local business audits (website, competitors, speed, SEO, branding, proposal) with Word / PowerPoint / Excel exports, a market scan and a video report.
//
// A native studio of this app: the screens are the shared modules in apps/smartreports-brand/studio (one source for both SmartVideo sites), bundled into this app's
// own build and drawn into this page. There is no iframe and no separate site. Everything that needs a server goes through ONE same-origin function,
// netlify/functions/smartreports-api.mjs, which checks the Clerk session and the paid access, signs the request with the person's id and forwards it to the
// SmartReports service on Beam (the persistent, heavy part: browser, Lighthouse, report files). The service only keeps what belongs to the signed person.
// See docs/SMARTREPORTS_NATIVE_STUDIO.md. The person's own OpenAI key (Settings -> API keys) goes only as a header of those calls; there is no platform key.
//
// Anyone can open the page. Buyers get the service; everyone else gets an Unlock button (the shared UpgradePrompt), never the service itself.
import { createEditorBanner } from '../lib/thumbnails.js';
import { hasPaidAccess, waitForClerkLoaded } from '../lib/clerkEntitlements.js';
import { openaiKeyHeader } from '../lib/openaiKeyHeader.js';
import { parseLocation } from '../lib/routeUrl.js';
import { saveBriefing } from '../lib/smartsales/briefing.ts';
import { openBusinessPractice } from '../lib/smartsalesLinks.js';
import { addProspectToDraftLocked, briefingFromHandoff, clientFromHandoff, parseHandoff, personalizeSourceFromHandoff, thumbDataFromHandoff, withAuditParams, HANDOFF_TYPE } from '../lib/smartreports/handoff.ts';
import { goTo } from '../lib/routeUrl.js';
import { auditPageSeed } from '../lib/smartreports/auditPage.ts';
import { mountSmartReports } from '../../apps/smartreports-brand/studio/index.js';
import '../../apps/smartreports-brand/studio/studio.css';

export const SMARTREPORTS_SOURCE_URL = 'https://github.com/deangilmoreremix/remix-new-editor/tree/develop/apps/smartreports';
export const SMARTREPORTS_API = '/api/smartreports/v1';
// What this site can open from an audit. Only these are offered by the studio, so it only shows buttons that lead somewhere. Video Pages opens its picker with the audit's text copy
// ready (this site's picker has no "create from a website" start, so the copy is seeded into the design the person picks). The Personalized Image Designer is the thumbnail action.
export const HOST_ACTIONS = ['practice', 'thumbnail', 'video-page', 'personalize', 'outreach'];

/**
 * Does what a framed audit asked for: open one studio with the business filled in. Nothing is created, published or sent here; the person decides next.
 * `deps` lets tests replace the studios. Returns a short notice to show, or '' when it worked.
 */
export async function runHandoff({ action, payload }, deps = {}) {
  const goPractice = deps.openPractice || ((a) => openBusinessPractice(a));
  const designer = deps.openDesigner || (async (ctx) => (await import('./thumbnail-free/designerDialog.js')).openThumbnailDesigner(ctx));
  if (action === 'practice') {
    const briefing = briefingFromHandoff(payload);
    if (!briefing) return 'This audit has no business name to practise with.';
    // SmartSales AI asks for its own plan when the person has none; nothing is sent to the business. saveBriefing keeps the older briefing when the browser will not store a
    // new one, and SmartSales would then practise with that business's facts instead (or none), so it opens only after a save.
    if (!(deps.save || saveBriefing)(briefing)) return 'This browser would not keep the business for SmartSales AI, so practice was not opened.';
    goPractice({ source: 'smartreports', businessName: briefing.businessName });
    return '';
  }
  if (action === 'thumbnail') {
    await designer({ source: 'smartreports', personalization: thumbDataFromHandoff(payload) });   // awaited: if the designer cannot load, the caller's error notice shows
    return '';
  }
  if (action === 'video-page') {
    // The Video Pages picker, opened with no video yet and the audit's copy ready (text only). The person picks a design, adds their own video or picture and presses Save, which makes a
    // draft: nothing is created, published or sent here. The studio keeps its own checks when a page is saved.
    const seed = auditPageSeed(payload);
    if (!seed) return 'This audit has no business name for Video Pages to use.';
    const openPicker = deps.openVideoPages || (async (o) => (await import('../lib/landingPages/pickerModal.js')).openLandingPagePicker(o));
    await openPicker({ auditSeed: seed, zIndex: 2200 });
    return '';
  }
  if (action === 'personalize') {
    // The Personalization modal, opened with no picture or video: the audited business fills its client form and the person adds the media. Nothing is generated here.
    const open = deps.openPersonalization || (async (o) => (await import('../features/personalization/mount.jsx')).openPersonalization(o));
    await open({
      source: personalizeSourceFromHandoff(payload), access: 'authenticated', originStudio: 'smartreports',
      initialClient: clientFromHandoff(payload), initialGuidedStep: 1,   // this site's modal has no brand-colour option: colours reach it only through the client form's own fields
    });
    return '';
  }
  if (action === 'outreach') {
    // The audited business joins the Video Outreach campaign DRAFT as a prospect (it needs the business email the website published). Nothing is generated, scheduled or sent:
    // the person uses the studio's own buttons. A campaign that has already been generated is left exactly as it is.
    // Written the way Video Outreach's own tab guard expects (inside its Web Lock): if another tab is editing the campaign nothing is added, because that tab would overwrite it.
    const added = await (deps.addProspect || addProspectToDraftLocked)(payload);
    if (!added.ok) {
      return added.reason === 'no-email' ? 'This website published no business email, so there is nothing to add to a campaign. Add the contact in Video Outreach.'
        : added.reason === 'campaign' ? 'Your current Video Outreach campaign is already generated, so it was left as it is. Finish or clear it, then try again.'
        : added.reason === 'full' ? 'Your Video Outreach campaign is full.'
        : added.reason === 'busy' ? 'Video Outreach is open for editing in another tab, so nothing was added (it would be overwritten). Close that tab, or add the contact there, then try again.'
        : 'This browser would not keep the contact for Video Outreach.';
    }
    (deps.goOutreach || (() => goTo('outreach')))();
    return added.status === 'exists' ? 'That business is already a contact in your Video Outreach draft.' : 'Added to your Video Outreach draft as a prospect. Nothing has been sent.';
  }
  return 'That action is not available here.';
}


/** Same-origin calls to the studio's API: the signed-in person's Clerk token, the studio header the function requires for writes, nothing else. */
export function createApiFetch(getClerk = () => globalThis.window?.Clerk, baseFetch = (...a) => globalThis.fetch(...a)) {
  return async (url, init = {}) => {
    const headers = new Headers(init.headers || {});
    let token = '';
    try { token = (await getClerk()?.session?.getToken?.()) || ''; } catch { /* signed out: the function answers 401 and the studio asks to sign in */ }
    if (token) headers.set('Authorization', `Bearer ${token}`);
    return baseFetch(url, { ...init, headers, credentials: 'same-origin' });
  };
}

/** A business from Lead Finder rides in the address (website, name, place); withAuditParams checks it and the studio gets it as audit, name, place. */
export function leadParams(search = new URLSearchParams(parseLocation().params).toString()) {
  try { return new URL(withAuditParams('https://studio.invalid/', search)).searchParams; } catch { return new URLSearchParams(); }
}

/**
 * The studio's direct action, checked before anything opens: what an audit says about a business comes from the audited website, so the request goes through the same
 * shape check as before (action offered here, every text field cleaned and cut). Returns the notice to show, or ''.
 */
export async function handleAction({ action, payload } = {}, deps = {}) {
  const request = parseHandoff({ type: HANDOFF_TYPE, v: 1, action, payload }, HOST_ACTIONS);
  if (!request) return 'That business could not be opened.';
  try { return await runHandoff(request, deps); } catch { return 'Could not open that studio. Try again.'; }
}

const ownKey = () => { try { return openaiKeyHeader()['X-OpenAI-Key'] || ''; } catch { return ''; } };

const NOTE_STYLE = 'margin:auto;max-width:460px;padding:24px;text-align:center;line-height:1.5;opacity:.9';

function note(text, action) {
  const box = document.createElement('div');
  box.setAttribute('style', NOTE_STYLE);
  const p = document.createElement('p');
  p.textContent = text;
  box.appendChild(p);
  if (action) {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = action.label;
    // An outline button in the SmartVideo look (neon border and neon text, no fill), as outline-buttons.css requires: a filled one is made transparent there and its dark label could not be read.
    b.setAttribute('style', 'margin-top:12px;padding:10px 20px;border-radius:8px;border:1px solid #d9ff00;background:transparent;color:#d9ff00;cursor:pointer;font:inherit;font-weight:700');
    b.addEventListener('click', action.run);
    box.appendChild(b);
  }
  return box;
}

export function SmartReportsPage() {
  const container = document.createElement('div');
  Object.assign(container.style, { width: '100%', display: 'flex', flexDirection: 'column', overflow: 'hidden' });
  const fit = () => {
    const header = document.querySelector('#app > header, header');
    const top = header ? Math.round(header.getBoundingClientRect().height) : 56;
    container.style.height = `calc(100dvh - ${top}px)`;
    container.style.position = 'sticky';
    container.style.top = `${top}px`;
  };
  fit();
  requestAnimationFrame(fit);
  window.addEventListener('resize', fit);

  const bar = document.createElement('div');
  Object.assign(bar.style, { display: 'flex', alignItems: 'center', gap: '12px', padding: '6px 14px', borderBottom: '1px solid rgba(128,128,128,.25)', background: 'rgba(128,128,128,.06)', fontSize: '12px' });
  const source = document.createElement('a');
  source.href = SMARTREPORTS_SOURCE_URL;
  source.target = '_blank';
  source.rel = 'noopener noreferrer';
  source.textContent = 'Source code (AGPL-3.0)';
  Object.assign(source.style, { marginLeft: 'auto', color: 'inherit', opacity: '.7' });
  bar.append(source);

  const stage = document.createElement('div');
  Object.assign(stage.style, { position: 'relative', flex: '1 1 0%', minHeight: '0', display: 'flex', flexDirection: 'column', overflow: 'auto' });
  container.append(createEditorBanner('smartreports', 'SmartReports', 'Local business audits: profile, reviews, competitors, speed and tech stack'), bar, stage);

  let closed = false;
  let studio = null;
  let studioUser = '';
  const apiFetch = createApiFetch();
  const userId = () => globalThis.window?.Clerk?.user?.id || '';
  const show = (el) => { stage.replaceChildren(el); };
  const dropStudio = () => { try { studio?.destroy(); } catch { /* already gone */ } studio = null; studioUser = ''; };

  async function unlock() {
    try {
      const { default: UpgradePrompt } = await import('./UpgradePrompt.js');
      await UpgradePrompt();
    } catch { /* the prompt could not load: stay on this page */ }
    evaluate();
  }

  const locked = () => note('SmartReports is included with SmartVideo full access. Sign in or unlock it to run local business audits.', { label: 'Unlock', run: unlock });

  function start() {
    const root = document.createElement('div');
    Object.assign(root.style, { flex: '1 1 0%', minHeight: '0' });
    show(root);
    studioUser = userId();
    studio = mountSmartReports(root, {
      api: SMARTREPORTS_API,
      fetch: apiFetch,
      openaiKey: ownKey,
      view: 'audit',
      // A business from Lead Finder rides in the address (website, name, place): the free audit opens with the form filled in. Nothing starts by itself.
      params: leadParams(),
      actions: HOST_ACTIONS,
      onAction: (request) => handleAction(request),
      signIn: () => { dropStudio(); show(locked()); },
      ai: false, // Browser AI needs a model host and the ONNX files served by this site: not enabled here (see docs/SMARTREPORTS_NATIVE_STUDIO.md)
    });
    // Wake the on-demand service while the person types the website: its first answer can take several seconds when it was asleep.
    apiFetch(`${SMARTREPORTS_API}/health`).catch(() => {});
  }

  function evaluate() {
    if (closed) return;
    if (!hasPaidAccess()) { dropStudio(); show(locked()); return; }
    // Already open for this person: leave it alone. A different person, or none yet: start clean, so nothing of the other person stays on the page.
    if (studio && studioUser === userId()) return;
    dropStudio();
    start();
  }

  // Decide with what Clerk has now, then follow it as it loads, signs in or out, or a purchase completes.
  show(note('Opening SmartReports…'));
  let stopListening = null;
  waitForClerkLoaded().then((clerk) => {
    if (closed) return;
    try {
      const stop = clerk?.addListener?.(() => evaluate());
      stopListening = typeof stop === 'function' ? stop : null;
    } catch { /* an old Clerk: the Unlock button still checks again */ }
    evaluate();
  });

  container.cleanup = () => {
    closed = true;
    window.removeEventListener('resize', fit);
    dropStudio();
    try { stopListening?.(); } catch { /* already gone */ }
  };
  return container;
}

export default SmartReportsPage;
