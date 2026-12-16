// Phantom Reach: local business audits (Google Business Profile, reviews, competitors, PageSpeed, tech stack) with PDF / DOCX / PPTX / XLSX export.
//
// Hosts the vendored upstream app (apps/phantomreach, AGPL-3.0) in an iframe. It is a Next.js + SQLite server with root-relative URLs, so it
// cannot live under a path of this site: it runs on its own origin, a sibling subdomain of this site (VITE_PHANTOMREACH_URL), so the Clerk
// session cookie reaches it. Upstream has no sign-in and its Settings page holds API keys, so the container puts an access gate in front of it
// (apps/phantomreach-brand/gateway) that applies the same rule as this page: signed in with SmartVideo full access. See
// apps/phantomreach-brand/README.md.
//
// Anyone can open the page. Buyers get the service; everyone else gets an Unlock button (the shared UpgradePrompt), never the service itself.
import { createEditorBanner } from '../lib/thumbnails.js';
import { hasPaidAccess, waitForClerkLoaded } from '../lib/clerkEntitlements.js';

export const PHANTOMREACH_SOURCE_URL = 'https://github.com/deangilmoreremix/remix-new-editor/tree/develop/apps/phantomreach';

/** The service origin from the build setting, or '' when it is not set or not safe to frame (https only; http only for localhost). */
export function phantomReachOrigin(raw = import.meta.env?.VITE_PHANTOMREACH_URL) {
  try {
    const url = new URL(String(raw || '').trim());
    const local = url.hostname === 'localhost' || url.hostname === '127.0.0.1';
    return url.protocol === 'https:' || (url.protocol === 'http:' && local) ? url.origin : '';
  } catch {
    return '';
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
    b.setAttribute('style', 'margin-top:12px;padding:8px 16px;border-radius:8px;border:1px solid currentColor;background:none;color:inherit;cursor:pointer;font:inherit;font-weight:600');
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

  const origin = phantomReachOrigin();
  let closed = false;
  let frame = null;
  const show = (el) => { stage.replaceChildren(el); frame = null; };

  async function unlock() {
    try {
      const { default: UpgradePrompt } = await import('./UpgradePrompt.js');
      await UpgradePrompt();
    } catch { /* the prompt could not load: stay on this page */ }
    evaluate();
  }

  function evaluate() {
    if (closed) return;
    if (!origin) { show(note('Phantom Reach is not set up on this site yet.')); return; }
    if (!hasPaidAccess()) {
      show(note('Phantom Reach is included with SmartVideo full access. Sign in or unlock it to run local business audits.', { label: 'Unlock', run: unlock }));
      return;
    }
    if (frame) return;
    frame = document.createElement('iframe');
    frame.title = 'Phantom Reach';
    frame.src = `${origin}/audits`;
    frame.setAttribute('allow', 'clipboard-write; fullscreen');
    Object.assign(frame.style, { position: 'absolute', inset: '0', width: '100%', height: '100%', border: '0', background: '#111214' });
    stage.replaceChildren(frame);
  }

  // Decide with what Clerk has now, then follow it as it loads, signs in or out, or a purchase completes.
  show(note('Opening Phantom Reach…'));
  let stopListening = null;
  waitForClerkLoaded().then((clerk) => {
    if (closed) return;
    try {
      const stop = clerk?.addListener?.(() => { if (!hasPaidAccess()) frame = null; evaluate(); });
      stopListening = typeof stop === 'function' ? stop : null;
    } catch { /* an old Clerk: the Unlock button still checks again */ }
    evaluate();
  });

  container.cleanup = () => {
    closed = true;
    window.removeEventListener('resize', fit);
    try { stopListening?.(); } catch { /* already gone */ }
  };
  return container;
}

export default PhantomReachPage;
