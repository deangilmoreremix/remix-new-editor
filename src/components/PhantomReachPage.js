// Phantom Reach: local business audits (Google Business Profile, reviews, competitors, PageSpeed, tech stack) with PDF / DOCX / PPTX / XLSX export.
//
// Hosts the vendored upstream app (apps/phantomreach, AGPL-3.0) in an iframe. It is a Next.js + SQLite server with root-relative URLs, so it
// cannot live under a path of this site: it runs on its own origin (phantomreach.smartvid.app, a Beam pod behind a Netlify proxy), the same way
// SmartAgentSDR does. Upstream has no sign-in and its Settings page holds API keys, so the pod only lets in someone SmartVideo vouches for:
// netlify/functions/phantomreach-session.mjs checks the Clerk session and the paid access and returns a URL carrying a token signed for
// 60 seconds; the frame loads it and the pod (apps/phantomreach-brand/gateway) sets its own session cookie. See docs/PHANTOMREACH_DEPLOYMENT.md.
//
// Anyone can open the page. Buyers get the service; everyone else gets an Unlock button (the shared UpgradePrompt), never the service itself.
import { createEditorBanner } from '../lib/thumbnails.js';
import { hasPaidAccess, waitForClerkLoaded } from '../lib/clerkEntitlements.js';
import { openaiKeyHeader } from '../lib/openaiKeyHeader.js';

export const PHANTOMREACH_SOURCE_URL = 'https://github.com/deangilmoreremix/remix-new-editor/tree/develop/apps/phantomreach';
const SESSION_ENDPOINT = '/.netlify/functions/phantomreach-session';
const REAUTH_LIMIT = 3; // sign-in requests per minute from the frame, so a broken setup cannot loop

/** What the session endpoint's answer means: { url } to open, or { problem } = 'locked' | 'not_configured' | 'unavailable'. */
export function readSessionAnswer(status, body) {
  if (status === 200 && typeof body?.url === 'string') {
    try {
      const u = new URL(body.url);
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
    // A filled lime button in the SmartVideo look (dark text on #d9ff00), not an outline.
    b.setAttribute('style', 'margin-top:12px;padding:10px 20px;border-radius:8px;border:1px solid #d9ff00;background:#d9ff00;color:#050505;cursor:pointer;font:inherit;font-weight:700');
    b.addEventListener('click', action.run);
    box.appendChild(b);
  }
  return box;
}

export function PhantomReachPage() {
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
  source.href = PHANTOMREACH_SOURCE_URL;
  source.target = '_blank';
  source.rel = 'noopener noreferrer';
  source.textContent = 'Source code (AGPL-3.0)';
  Object.assign(source.style, { marginLeft: 'auto', color: 'inherit', opacity: '.7' });
  bar.append(source);

  const stage = document.createElement('div');
  Object.assign(stage.style, { position: 'relative', flex: '1 1 0%', minHeight: '0', display: 'flex' });
  container.append(createEditorBanner('phantomreach', 'Phantom Reach', 'Local business audits: profile, reviews, competitors, speed and tech stack'), bar, stage);

  let closed = false;
  let frame = null;
  let frameOrigin = '';
  let frameUser = '';
  let inFlight = false;
  let recent = [];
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
      if (frame) { frame.src = answer.url; return; }
      frame = document.createElement('iframe');
      frame.title = 'Phantom Reach';
      frame.src = answer.url;
      frame.setAttribute('allow', 'clipboard-write; fullscreen');
      Object.assign(frame.style, { position: 'absolute', inset: '0', width: '100%', height: '100%', border: '0', background: '#111214' });
      stage.replaceChildren(frame);
      return;
    }
    dropFrame();
    if (answer.problem === 'locked') { show(note('Phantom Reach is included with SmartVideo full access. Sign in or unlock it to run local business audits.', { label: 'Unlock', run: unlock })); return; }
    if (answer.problem === 'not_configured') { show(note('Phantom Reach is not set up on this site yet.')); return; }
    show(note('Could not open Phantom Reach. Try again in a moment.', { label: 'Try again', run: open }));
  }

  function evaluate() {
    if (closed) return;
    if (!hasPaidAccess()) {
      dropFrame();
      show(note('Phantom Reach is included with SmartVideo full access. Sign in or unlock it to run local business audits.', { label: 'Unlock', run: unlock }));
      return;
    }
    // Already open for this person: leave it alone. A different person, or no frame yet: ask for a way in.
    if (frame && frameUser === userId()) return;
    if (!frame) show(note('Opening Phantom Reach…'));
    open();
  }

  // The frame says "ask SmartVideo for a new way in" when its session has ended. Only that frame, from the service's origin, a few times a minute.
  const onMessage = (e) => {
    if (!frame || e.source !== frame.contentWindow || e.origin !== frameOrigin || e.data?.type !== 'phantomreach:reauth') return;
    const t = Date.now();
    recent = recent.filter((x) => t - x < 60_000);
    if (recent.length >= REAUTH_LIMIT) { dropFrame(); show(note('Phantom Reach did not accept the sign-in.', { label: 'Try again', run: open })); return; }
    recent.push(t);
    open();
  };
  window.addEventListener('message', onMessage);

  // Decide with what Clerk has now, then follow it as it loads, signs in or out, or a purchase completes.
  show(note('Opening Phantom Reach…'));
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

export default PhantomReachPage;
