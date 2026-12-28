// SmartReports: local business audits (Google Business Profile, reviews, competitors, PageSpeed, tech stack) with PDF / DOCX / PPTX / XLSX export.
//
// Hosts the vendored upstream app (apps/smartreports, AGPL-3.0) in an iframe. It is a Next.js + SQLite server with root-relative URLs, so it
// cannot live under a path of this site: it runs on its own origin (smartreports.smartvid.app, a Beam pod behind a Netlify proxy), the same way
// SmartAgentSDR does. Upstream has no sign-in and its Settings page holds API keys, so the pod only lets in someone SmartVideo vouches for:
// netlify/functions/smartreports-session.mjs checks the Clerk session and the paid access and returns a URL carrying a token signed for
// 60 seconds; the frame loads it and the pod (apps/smartreports-brand/gateway) sets its own session cookie. See docs/SMARTREPORTS_DEPLOYMENT.md.
//
// Anyone can open the page. Buyers get the service; everyone else gets an Unlock button (the shared UpgradePrompt), never the service itself.
import { createEditorBanner } from '../lib/thumbnails.js';
import { hasPaidAccess, waitForClerkLoaded } from '../lib/clerkEntitlements.js';
import { openaiKeyHeader } from '../lib/openaiKeyHeader.js';
import { parseLocation } from '../lib/routeUrl.js';
import { saveBriefing } from '../lib/smartsales/briefing.ts';
import { openBusinessPractice } from '../lib/smartsalesLinks.js';
import { addProspectToDraftLocked, briefingFromHandoff, clientFromHandoff, hostMessage, isHello, parseHandoff, personalizeSourceFromHandoff, thumbDataFromHandoff, withAuditParams, HANDOFF_TYPE } from '../lib/smartreports/handoff.ts';
import { goTo } from '../lib/routeUrl.js';
import { auditPageSeed } from '../lib/smartreports/auditPage.ts';

export const SMARTREPORTS_SOURCE_URL = 'https://github.com/deangilmoreremix/remix-new-editor/tree/develop/apps/smartreports';
const SESSION_ENDPOINT = '/.netlify/functions/smartreports-session';
const REAUTH_LIMIT = 3; // sign-in requests per minute from the frame, so a broken setup cannot loop
const HANDOFF_LIMIT = 10; // direct actions per minute from the frame
// What this site can open from an audit. Only these are announced to the frame, so it only shows buttons that lead somewhere. Video Pages opens its picker with the audit's text copy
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

/** What the session endpoint's answer means: { url } to open, or { problem } = 'locked' | 'not_configured' | 'unavailable'. */
export function readSessionAnswer(status, body) {
  if (status === 200 && typeof body?.url === 'string') {
    try {
      const u = new URL(body.url);
      // A sign-in address never carries a username or password; one that does is not ours, so it is not framed.
      if (u.username || u.password) return { problem: 'unavailable' };
      if (u.protocol === 'https:' || (u.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(u.hostname))) return { url: u.href, origin: u.origin };
    } catch { /* not a web address */ }
    return { problem: 'unavailable' };
  }
  if (status === 401 || status === 403) return { problem: 'locked' };
  if (status === 503 && body?.error === 'not_configured') return { problem: 'not_configured' };
  return { problem: 'unavailable' };
}

async function requestSignInUrl(clerk) {
  try {
    const token = await clerk?.session?.getToken?.();
    if (!token) return { problem: 'locked' };
    const res = await fetch(SESSION_ENDPOINT, { method: 'POST', headers: { Authorization: `Bearer ${token}`, ...openaiKeyHeader() } });
    return readSessionAnswer(res.status, await res.json().catch(() => ({})));
  } catch {
    return { problem: 'unavailable' };
  }
}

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
  Object.assign(bar.style, { display: 'flex', alignItems: 'center', gap: '12px', padding: '6px 14px', borderBottom: '1px solid rgba(128,128,128,.25)', background: 'rgba(128,128,128,.06)', fontSize: '12.5px' });
  const source = document.createElement('a');
  source.href = SMARTREPORTS_SOURCE_URL;
  source.target = '_blank';
  source.rel = 'noopener noreferrer';
  source.textContent = 'Source code (AGPL-3.0)';
  Object.assign(source.style, { marginLeft: 'auto', color: 'inherit', opacity: '.7' });
  const noticeEl = document.createElement('span');
  noticeEl.setAttribute('role', 'status');
  Object.assign(noticeEl.style, { color: '#f5c542' });
  const setNotice = (text) => { noticeEl.textContent = text || ''; };
  bar.append(noticeEl, source);

  const stage = document.createElement('div');
  Object.assign(stage.style, { position: 'relative', flex: '1 1 0%', minHeight: '0', display: 'flex' });
  container.append(createEditorBanner('smartreports', 'SmartReports', 'Local business audits: profile, reviews, competitors, speed and tech stack'), bar, stage);

  let closed = false;
  let frame = null;
  let frameOrigin = '';
  let frameUser = '';
  let inFlight = false;
  let recent = [];
  let recentHandoffs = [];
  const userId = () => globalThis.window?.Clerk?.user?.id || '';
  const show = (el) => { stage.replaceChildren(el); frame = null; };
  const dropFrame = () => { frame = null; frameOrigin = ''; frameUser = ''; };

  async function unlock() {
    try {
      const { default: UpgradePrompt } = await import('./UpgradePrompt.js');
      await UpgradePrompt();
    } catch { /* the prompt could not load: stay on this page */ }
    evaluate();
  }

  async function open() {
    if (inFlight) return;
    inFlight = true;
    const user = userId();
    const answer = await requestSignInUrl(globalThis.window?.Clerk);
    inFlight = false;
    if (closed) return;
    // Someone else signed in while we were asking: never show them this workspace.
    if (userId() !== user) { dropFrame(); evaluate(); return; }
    if (answer.url) {
      frameOrigin = answer.origin;
      frameUser = user;
      // A business from Lead Finder rides in the address (website, name, place): the service lands on its free audit with the form filled in. Nothing starts by itself.
      const framed = withAuditParams(answer.url, new URLSearchParams(parseLocation().params).toString());
      if (frame) { frame.src = framed; return; }
      frame = document.createElement('iframe');
      frame.title = 'SmartReports';
      frame.src = framed;
      frame.setAttribute('allow', 'clipboard-write; fullscreen');
      Object.assign(frame.style, { position: 'absolute', inset: '0', width: '100%', height: '100%', border: '0', background: '#111214' });
      stage.replaceChildren(frame);
      return;
    }
    dropFrame();
    if (answer.problem === 'locked') { show(note('SmartReports is included with SmartVideo full access. Sign in or unlock it to run local business audits.', { label: 'Unlock', run: unlock })); return; }
    if (answer.problem === 'not_configured') { show(note('SmartReports is not set up on this site yet.')); return; }
    show(note('Could not open SmartReports. Try again in a moment.', { label: 'Try again', run: open }));
  }

  function evaluate() {
    if (closed) return;
    if (!hasPaidAccess()) {
      dropFrame();
      show(note('SmartReports is included with SmartVideo full access. Sign in or unlock it to run local business audits.', { label: 'Unlock', run: unlock }));
      return;
    }
    // Already open for this person: leave it alone. A different person, or no frame yet: ask for a way in.
    if (frame && frameUser === userId()) return;
    if (!frame) show(note('Opening SmartReports…'));
    open();
  }

  // The frame says "ask SmartVideo for a new way in" when its session has ended. Only that frame, from the service's origin, a few times a minute.
  const onMessage = (e) => {
    if (!frame || e.source !== frame.contentWindow || e.origin !== frameOrigin) return;
    // The frame asks what this site can open; the answer goes to its origin only, never '*'.
    if (isHello(e.data)) { try { frame.contentWindow.postMessage(hostMessage(HOST_ACTIONS), frameOrigin); } catch { /* the frame went away */ } return; }
    if (e.data?.type === HANDOFF_TYPE) {
      const request = parseHandoff(e.data, HOST_ACTIONS);
      if (!request) return;
      const at = Date.now();
      recentHandoffs = recentHandoffs.filter((x) => at - x < 60_000);
      if (recentHandoffs.length >= HANDOFF_LIMIT) return;
      recentHandoffs.push(at);
      Promise.resolve(runHandoff(request)).then(setNotice, () => setNotice('Could not open that studio. Try again.'));
      return;
    }
    if (e.data?.type !== 'smartreports:reauth') return;
    const t = Date.now();
    recent = recent.filter((x) => t - x < 60_000);
    if (recent.length >= REAUTH_LIMIT) { dropFrame(); show(note('SmartReports did not accept the sign-in.', { label: 'Try again', run: open })); return; }
    recent.push(t);
    open();
  };
  window.addEventListener('message', onMessage);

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
    window.removeEventListener('message', onMessage);
    try { stopListening?.(); } catch { /* already gone */ }
  };
  return container;
}

export default SmartReportsPage;
