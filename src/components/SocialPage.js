// Social (Postmill) — the shared Postmill service (social.smartvid.app), framed from its own origin.
//
// First-party host page for two things: (1) the signed-in customer's own Postmill workspace, opened with the same sign-in as
// netlify/functions/postmill-session.js (Clerk session + existing full access; the server hands back a URL carrying a 60-second
// signed token), and (2) the host side of Postmill's Bulk Create "Personalized video" output. While this page is open the Bulk
// Create dialog inside the frame can ask THIS window to render its rows (services/postmill/bridge), see
// features/personalization/shared/personalization/PostmillBulkBridgeHost.tsx. The bridge is mounted only after the server has
// confirmed access, and only on this page.
//
// People who are signed out or have not bought full access (the server answers signed_out / not_entitled, before it ever checks or wakes
// the Postmill service) get a locked preview instead: real screenshots of the workspace, and the shared UpgradePrompt on any click. That
// costs nothing to serve (no Postmill account is created for them and the sleeping service stays asleep). After they sign in or buy, the
// page asks the server again and opens the real workspace without a reload.
//
// In the side menu (Marketing & Outreach group, "SmartSocial"); #/social opens it. Unpaid visitors get the locked preview described above.
import { mountStudioChrome } from '../lib/studioChrome.js';
import { createEditorBanner } from '../lib/thumbnails.js';

export const SESSION_ENDPOINT = '/.netlify/functions/postmill-session';
const ERROR_LINES = {
  signed_out: 'Sign in to open Social.',
  not_signed_in: 'Sign in to open Social.',
  not_entitled: 'Social is part of SmartVideo AI full access.',
  email_not_verified: 'Confirm your email address in your SmartVideo AI account to open Social.',
  not_configured: 'Social is not set up on this site yet.',
};
const GENERIC_ERROR = 'Could not open Social.';
// Server answers that mean "this person has not bought it (or is not signed in)": show the locked preview.
export const LOCKED_ERRORS = new Set(['signed_out', 'not_signed_in', 'not_entitled']);
export const PREVIEW_LINE = 'Preview: upgrade to SmartVideo AI full access to use Social';
export const UPGRADE = { feature: 'Social', title: 'Unlock Social with SmartVideo AI full access' };
// Real screenshots of the Postmill workspace (public/social-preview). Nothing in the preview does anything but open the upgrade prompt.
export const PREVIEW_SLIDES = [
  { id: 'calendar', title: 'Calendar', caption: 'Plan every post on one calendar: drafts, approvals and publishing history.' },
  { id: 'composer', title: 'Composer', caption: 'Write once, tailor it per channel, preview it, save it as a draft.' },
  { id: 'designer', title: 'Designer', caption: 'Layers, type and brand assets for posts, ads and thumbnails.' },
  { id: 'video-editor', title: 'Video editor', caption: 'A timeline editor for short videos, with captions, music and export.' },
  { id: 'media', title: 'Creative Suite', caption: 'Free stock media and your own AI studios in one media hub.' },
  { id: 'bulk-create', title: 'Bulk Create', caption: 'Turn a spreadsheet into hundreds of personalized designs or videos.' },
];
export const previewImageUrl = (slide) => `/social-preview/${slide.id}.webp`;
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

const previewEl = (tag, css, text) => {
  const n = document.createElement(tag);
  if (css) n.style.cssText = css;
  if (text !== undefined) n.textContent = text;
  return n;
};

/** The locked preview: real screenshots, a banner and one Unlock button. `onUnlock` opens the upgrade prompt. */
export function createSocialPreview(onUnlock) {
  const wrap = previewEl('div', 'position:absolute;inset:0;overflow:auto;display:flex;flex-direction:column;gap:12px;padding:16px;color:#e4e4e7;');
  wrap.setAttribute('data-social-preview', '');
  const bar = previewEl('div', 'display:flex;flex-wrap:wrap;align-items:center;gap:12px;padding:10px 14px;border:1px solid #27272a;border-radius:12px;background:#111113;');
  const badge = previewEl('span', 'font-size:11px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;padding:3px 8px;border-radius:999px;background:#f59e0b;color:#111;', 'Preview');
  const line = previewEl('span', 'flex:1;min-width:200px;font-size:14px;', PREVIEW_LINE);
  const unlock = previewEl('button', 'font-size:14px;font-weight:700;padding:8px 16px;border-radius:10px;border:0;cursor:pointer;background:#2563eb;color:#fff;', 'Unlock Social');
  unlock.type = 'button';
  unlock.setAttribute('data-social-unlock', '');
  unlock.addEventListener('click', onUnlock);
  bar.append(badge, line, unlock);

  const shot = previewEl('button', 'display:block;width:100%;max-width:1100px;margin:0 auto;padding:0;border:1px solid #27272a;border-radius:12px;overflow:hidden;background:#09090b;cursor:pointer;');
  shot.type = 'button';
  shot.setAttribute('data-social-shot', '');
  shot.setAttribute('aria-label', 'Unlock Social to use this');
  const img = previewEl('img', 'display:block;width:100%;height:auto;');
  img.decoding = 'async';
  shot.appendChild(img);
  shot.addEventListener('click', onUnlock);
  const caption = previewEl('p', 'margin:0 auto;max-width:1100px;width:100%;font-size:14px;color:#a1a1aa;');
  caption.setAttribute('data-social-caption', '');

  const tabs = previewEl('div', 'display:flex;flex-wrap:wrap;gap:8px;justify-content:center;');
  const buttons = PREVIEW_SLIDES.map((slide) => {
    const b = previewEl('button', 'font-size:13px;padding:6px 12px;border-radius:999px;border:1px solid #3f3f46;background:transparent;color:#d4d4d8;cursor:pointer;', slide.title);
    b.type = 'button';
    b.setAttribute('data-social-tab', slide.id);
    b.addEventListener('click', () => select(slide.id));
    tabs.appendChild(b);
    return b;
  });
  function select(id) {
    const slide = PREVIEW_SLIDES.find((x) => x.id === id) || PREVIEW_SLIDES[0];
    img.src = previewImageUrl(slide);
    img.alt = `${slide.title} in the Social workspace (preview)`;
    caption.textContent = `${slide.title}: ${slide.caption}`;
    buttons.forEach((b) => { const on = b.getAttribute('data-social-tab') === slide.id; b.style.background = on ? '#27272a' : 'transparent'; b.setAttribute('aria-pressed', on ? 'true' : 'false'); });
  }
  select(PREVIEW_SLIDES[0].id);
  wrap.append(bar, shot, caption, tabs);
  return wrap;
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
  // Where the customer approves or rejects what an AI agent wants to spend (AgentSpendApprovalPanel). It renders nothing until an agent asks.
  const agentStrip = document.createElement('div');
  agentStrip.setAttribute('data-social-agent-spend', '');
  agentStrip.style.cssText = 'flex:none;padding:0 14px;background:#09090b;min-height:0;';
  container.appendChild(agentStrip);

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
  let agentRoot = null;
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
      const getSessionToken = async () => (await clerkNow()?.session?.getToken()) ?? null;
      // durable: every batch and finished video is kept in this browser, so a reload resumes a running batch and the batch panel keeps the history.
      root.render(createElement(PostmillBulkBridgeHost, { getSessionToken, durable: true }));
      const { AgentSpendHost } = await import('../features/personalization/shared/personalization/AgentSpendHost.tsx');
      if (closed) return;
      agentRoot = createRoot(agentStrip);
      agentRoot.render(createElement(AgentSpendHost, { getSessionToken }));
    } catch (e) {
      console.warn('[social] the Bulk Create video bridge could not start', e);
    }
  };

  // `/social?openBulkProject=<id>` (the dialog's "Open project" link): open that saved Bulk Create project in the personalization editor.
  const openProjectFromLink = async () => {
    try {
      const { parseLocation } = await import('../lib/routeUrl.js');
      const { readOpenBulkProject } = await import('../features/personalization/shared/personalization/bulkProjects.ts');
      const id = readOpenBulkProject(new URLSearchParams(parseLocation().params).toString());
      if (!id || closed) return;
      const { openBulkProject } = await import('../features/personalization/shared/personalization/bulkProjects.ts');
      const result = await openBulkProject(id);
      if (!result.ok && !closed) (await import('../lib/loading.js')).showToast(result.error, 'error');
    } catch (e) {
      console.warn('[social] could not open the Bulk Create project', e);
    }
  };

  let upgrading = false;
  const showPreview = () => { if (!closed) stage.replaceChildren(createSocialPreview(unlock)); };
  // The same upgrade screen every studio uses: it signs people in first if needed and lets them buy; closing it checks again.
  async function unlock() {
    if (upgrading) return;
    upgrading = true;
    try {
      const { default: UpgradePrompt } = await import('./UpgradePrompt.js');
      await UpgradePrompt(UPGRADE);
    } catch {
      /* the prompt could not load: stay on the preview */
    } finally {
      upgrading = false;
    }
    if (closed) return;
    // A sign-in or purchase may have been made: ask the server again (it decides). Still locked = back to the preview.
    stage.replaceChildren(note);
    note.textContent = 'Opening Social…';
    open();
  }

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
    if (!result.url && LOCKED_ERRORS.has(result.error)) { showPreview(); return; }
    if (!result.url) { note.textContent = ERROR_LINES[result.error] || GENERIC_ERROR; return; }
    const frame = document.createElement('iframe');
    frame.title = 'Social';
    frame.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;border:none;background:#09090b;display:block;';
    frame.setAttribute('allow', 'clipboard-write; fullscreen');
    frame.src = result.url;
    stage.replaceChildren(frame);
    mountBridge();
    openProjectFromLink();
  };
  open();

  container.cleanup = () => {
    closed = true;
    try { root?.unmount(); } catch { /* already gone */ }
    root = null;
    try { agentRoot?.unmount(); } catch { /* already gone */ }
    agentRoot = null;
  };

  return container;
}

export default SocialPage;
