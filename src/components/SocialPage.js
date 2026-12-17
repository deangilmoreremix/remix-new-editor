// Social (Postmill) — the shared Postmill service (social.smartvid.app), framed from its own origin.
//
// First-party host page for two things: (1) the signed-in customer's own Postmill workspace, opened with the same sign-in as
// netlify/functions/postmill-session.js (Clerk session + existing full access; the server hands back a URL carrying a 60-second
// signed token), and (2) the host side of Postmill's Bulk Create "Personalized video" output. While this page is open the Bulk
// Create dialog inside the frame can ask THIS window to render its rows (services/postmill/bridge), see
// features/personalization/shared/personalization/PostmillBulkBridgeHost.tsx. The bridge is mounted only after the server has
// confirmed access, and only on this page.
//
// Not in a menu yet (see NOT_IN_MENUS in scripts/generate-studio-docs.mjs); #/social opens it.
import { mountStudioChrome } from '../lib/studioChrome.js';
import { createEditorBanner } from '../lib/thumbnails.js';

export const SESSION_ENDPOINT = '/.netlify/functions/postmill-session';
const ERROR_LINES = {
  signed_out: 'Sign in to open Social.',
  not_signed_in: 'Sign in to open Social.',
  not_entitled: 'Social is part of SmartVideo full access.',
  email_not_verified: 'Confirm your email address in your SmartVideo account to open Social.',
  not_configured: 'Social is not set up on this site yet.',
};
const GENERIC_ERROR = 'Could not open Social.';
export const STARTING_NOTE = 'Starting Social… the first open after a quiet period can take up to a minute.';
export const NOT_RESPONDING_NOTE = 'Social is not responding. Try again in a minute.';
export const START_WAIT_LIMIT_MS = 120000;

/** Asks the server for a signed Postmill sign-in URL. Resolves to { url } or { error } (a server error code, or something unexpected). */
export async function requestPostmillUrl(clerk, fetchImpl = fetch) {
  if (!clerk?.user || !clerk?.session) return { error: 'signed_out' };
  try {
    const token = await clerk.session.getToken();
    const res = await fetchImpl(SESSION_ENDPOINT, { method: 'POST', headers: { Authorization: `Bearer ${token}` } });
    const body = await res.json().catch(() => ({}));
    if (res.ok && typeof body.url === 'string') return { url: body.url };
    // The service was asleep and is starting (the server's health check is what woke it): ask again shortly.
    if (res.status === 202 && body.status === 'starting') return { starting: true, retryAfter: Number(body.retry_after) > 0 ? Number(body.retry_after) : 3 };
    return { error: body.error || `http_${res.status}` };
  } catch {
    return { error: 'network' };
  }
}

export function SocialPage() {
  const container = document.createElement('div');
  container.className = 'w-full h-full flex flex-col overflow-hidden bg-app-bg';
  mountStudioChrome(container, { currentRoute: 'social' });
  container.appendChild(createEditorBanner('social', 'Social', 'Plan, create and publish social posts'));

  const bridgeStrip = document.createElement('div');
  bridgeStrip.setAttribute('data-social-bridge', '');
  bridgeStrip.style.cssText = 'flex:none;padding:6px 14px;background:#09090b;border-bottom:1px solid #27272a;min-height:0;';
  bridgeStrip.hidden = true;
  container.appendChild(bridgeStrip);

  const stage = document.createElement('div');
  stage.style.cssText = 'flex:1;min-height:0;position:relative;background:#09090b;color:#a1a1aa;font-size:14px;';
  const note = document.createElement('p');
  note.setAttribute('data-social-status', '');
  note.style.cssText = 'margin:0;padding:24px;';
  note.textContent = 'Opening Social…';
  stage.appendChild(note);
  container.appendChild(stage);

  let closed = false;
  let root = null;
  let ticket = 0;
  const clerkNow = () => (typeof window !== 'undefined' ? window.Clerk : undefined);

  const mountBridge = async () => {
    if (root || closed) return;
    try {
      const [{ createElement }, { createRoot }, { PostmillBulkBridgeHost }] = await Promise.all([
        import('react'),
        import('react-dom/client'),
        import('../features/personalization/shared/personalization/PostmillBulkBridgeHost.tsx'),
      ]);
      if (closed || root) return;
      bridgeStrip.hidden = false;
      root = createRoot(bridgeStrip);
      root.render(createElement(PostmillBulkBridgeHost, { getSessionToken: async () => (await clerkNow()?.session?.getToken()) ?? null }));
    } catch (e) {
      console.warn('[social] the Bulk Create video bridge could not start', e);
    }
  };

  const open = async () => {
    ticket += 1;
    const mine = ticket;
    const startedAt = Date.now();
    let result = await requestPostmillUrl(clerkNow());
    while (result.starting && !closed && mine === ticket) {
      if (Date.now() - startedAt > START_WAIT_LIMIT_MS) { note.textContent = NOT_RESPONDING_NOTE; return; }
      note.textContent = STARTING_NOTE;
      await new Promise((resolve) => setTimeout(resolve, result.retryAfter * 1000));
      if (closed || mine !== ticket) return;
      result = await requestPostmillUrl(clerkNow());
    }
    if (closed || mine !== ticket) return;
    if (!result.url) { note.textContent = ERROR_LINES[result.error] || GENERIC_ERROR; return; }
    const frame = document.createElement('iframe');
    frame.title = 'Social';
    frame.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;border:none;background:#09090b;display:block;';
    frame.setAttribute('allow', 'clipboard-write; fullscreen');
    frame.src = result.url;
    stage.replaceChildren(frame);
    mountBridge();
  };
  open();

  container.cleanup = () => {
    closed = true;
    try { root?.unmount(); } catch { /* already gone */ }
    root = null;
  };

  return container;
}

export default SocialPage;
