// SmartVidDownloader (formerly Media Hub) — hosts the vendored upstream VidBee web app (apps/vidbee) in an iframe.
// Like BrandStudioIframe this is a shell: all download / queue / RSS / transcription UI is upstream's.
// Access: the backend gate (backend/services/vidbeeProxy.js) issues a short-lived cookie to buyers of SmartVideo full access,
// and checks it on every request; this page only decides what to show.
// Everyone sees the app: until it opens (a visitor, someone who has not bought, a buyer while the gate wakes, or a problem)
// the page shows a preview of SmartVidDownloader's own home screen with one quiet status line. A buyer who is signed in
// with their SmartVid account goes straight in with no click; anyone else's click on the preview opens the upgrade
// screen (UpgradePrompt), which also signs people in.
import { mountStudioChrome } from '../lib/studioChrome.js';
import { mediaDownload } from '../lib/mediaDownloadClient.js';
import { uploadToContentLibrary } from '../lib/contentLibrary.js';
import { openVidbeeSession } from '../lib/vidbeeSession.js';
import { hasPaidAccess } from '../lib/clerkEntitlements.js';
import { createStudioVideoPagesButton } from './studio/studioVideoPagesButton.js';

const backendBase = () => {
  // VITE_VIDBEE_BACKEND_URL points only SmartVidDownloader at the Beam backend; the shared VITE_BACKEND_URL also switches VideoDB, stock media, Director, etc.
  if (typeof import.meta !== 'undefined' && import.meta.env?.VITE_VIDBEE_BACKEND_URL) return import.meta.env.VITE_VIDBEE_BACKEND_URL.replace(/\/$/, '');
  if (typeof import.meta !== 'undefined' && import.meta.env?.VITE_BACKEND_URL) return import.meta.env.VITE_BACKEND_URL.replace(/\/$/, '');
  // eslint-disable-next-line no-underscore-dangle
  if (typeof window !== 'undefined' && window.__BACKEND_URL__) return window.__BACKEND_URL__.replace(/\/$/, '');
  return '';
};

async function accessToken(opts) {
  try {
    const { getSupabaseAccessToken } = await import('../lib/supabase.js');
    return await getSupabaseAccessToken(opts);
  } catch {
    return null;
  }
}

// True when the token just issued could not check the purchase (sv_paid is false only because the check failed).
async function paidCheckFailed() {
  try {
    const { getPaidCheckFailed } = await import('../lib/supabase.js');
    return getPaidCheckFailed() === true;
  } catch {
    return false;
  }
}

// The frame learns our origin from ?parent= so its reconnect message is sent only to us, never to '*'.
const frameUrl = (url) => {
  const u = new URL(url, window.location.href);
  u.searchParams.set('parent', window.location.origin);
  return u.toString();
};

// Clerk loads after the page. Until it has, nobody looks signed in, so wait for it (behind the preview) before asking for
// a session; otherwise a buyer who opens /media-hub directly would be shown the locked preview.
export async function whenClerkReady({ maxMs = 15000, stepMs = 250, sleep = (ms) => new Promise((r) => setTimeout(r, ms)), getClerk = () => globalThis.window?.Clerk } = {}) {
  const until = Date.now() + maxMs;
  for (;;) {
    const clerk = getClerk();
    if (clerk?.loaded || clerk?.user) return clerk;
    if (Date.now() >= until) return null;
    await sleep(stepMs);
  }
}

// ---- The preview: the SmartVidDownloader home screen, drawn here so everyone can see the app before it opens. ----
// Same layout and labels as the real VidBee screen (apps/vidbee, packages/i18n/src/locales/en.json + brand overrides);
// nothing in it works. Every control calls onAction, which unlocks, retries or waits depending on where the page is.
const svg = (paths, size = 18) => `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths.map((d) => `<path d="${d}"/>`).join('')}</svg>`;
const ICONS = {
  home: ['m3 9 9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z', 'M9 22V12h6v10'],
  chat: ['M7.9 20A9 9 0 1 0 4 16.1L2 22Z'],
  rss: ['M4 11a9 9 0 0 1 9 9', 'M4 4a16 16 0 0 1 16 16', 'M5 20a1 1 0 1 0 0-2 1 1 0 0 0 0 2'],
  tools: ['M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z'],
  settings: ['M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z', 'M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z'],
  info: ['M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20z', 'M12 16v-4', 'M12 8h.01'],
  history: ['M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8', 'M3 3v5h5', 'M12 7v5l4 2'],
  plus: ['M5 12h14', 'M12 5v14'],
  chevron: ['m6 9 6 6 6-6'],
  filter: ['M22 3H2l8 9.46V19l4 2v-8.54L22 3z'],
  download: ['M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4', 'M7 10l5 5 5-5', 'M12 15V3'],
  paste: ['M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2', 'M9 2h6a1 1 0 0 1 1 1v2a1 1 0 0 1-1 1H9a1 1 0 0 1-1-1V3a1 1 0 0 1 1-1z'],
  layers: ['m12 2 10 5-10 5L2 7z', 'm2 17 10 5 10-5', 'm2 12 10 5 10-5'],
  lock: ['M5 11h14v10H5z', 'M7 11V7a5 5 0 0 1 10 0v4'],
};
const LIME = '#d9ff00';

function el(tag, css = '', text) {
  const n = document.createElement(tag);
  if (css) n.style.cssText = css;
  if (text !== undefined) n.textContent = text;
  return n;
}

export function buildPreview({ onAction }) {
  const root = el('div', 'flex:1;min-height:0;display:flex;background:#000;color:#e4e4e7;font-size:14px;');
  root.setAttribute('data-vidbee-preview', '');

  const control = (tag, css, action, label) => {
    const n = el(tag, css);
    if (tag === 'button') n.type = 'button';
    n.setAttribute('data-vidbee-action', action);
    if (label) n.setAttribute('aria-label', label);
    n.addEventListener('click', () => onAction(action));
    return n;
  };
  const withIcon = (n, icon, text, size) => {
    n.insertAdjacentHTML('beforeend', svg(ICONS[icon], size));
    if (text) n.appendChild(el('span', '', text));
    return n;
  };

  // Left rail: SmartVidDownloader's own menu.
  // Hidden on phones (no inline display, so the class decides), like the real app's collapsed menu.
  const side = el('div', 'width:84px;flex-shrink:0;border-right:1px solid #1a1a1a;flex-direction:column;align-items:center;gap:18px;padding:22px 0 18px;');
  side.className = 'hidden sm:flex';
  const brand = el('div', 'display:flex;flex-direction:column;align-items:center;gap:6px;text-align:center;font-size:12px;font-weight:600;line-height:1.2;color:#e4e4e7;');
  const mark = el('div', 'width:40px;height:40px;border-radius:12px;display:flex;align-items:center;justify-content:center;color:#1a1200;background:linear-gradient(160deg,#ffcf6b,#f59e0b);');
  mark.insertAdjacentHTML('beforeend', svg(ICONS.download, 20));
  brand.append(mark, el('div', '', 'SmartVid'), el('div', '', 'Downloader'));
  side.appendChild(brand);
  const navItem = (icon, text, action, active) => {
    const b = control('button', `display:flex;flex-direction:column;align-items:center;gap:6px;background:none;border:0;cursor:pointer;font-size:12px;color:${active ? '#fff' : '#a1a1aa'};`, action);
    const chip = el('div', `width:44px;height:44px;border-radius:14px;display:flex;align-items:center;justify-content:center;${active ? `background:#1c2400;color:${LIME};` : ''}`);
    chip.insertAdjacentHTML('beforeend', svg(ICONS[icon], 18));
    b.append(chip, el('span', '', text));
    return b;
  };
  side.append(navItem('home', 'Home', 'home', true), navItem('chat', 'Chat', 'chat'), navItem('rss', 'Subscribe', 'subscribe'), navItem('tools', 'Tools', 'tools'));
  side.appendChild(el('div', 'flex:1;'));
  const iconBtn = (icon, action, label) => withIcon(control('button', 'background:none;border:0;color:#a1a1aa;cursor:pointer;padding:6px;', action, label), icon, '', 18);
  side.append(iconBtn('settings', 'settings', 'Settings'), iconBtn('info', 'about', 'About'));

  const main = el('div', 'flex:1;min-width:0;display:flex;flex-direction:column;gap:16px;padding:20px 24px;overflow:auto;');

  // One quiet line saying what this screen is (a preview, starting, or a problem) with its one button.
  const status = el('div', 'display:flex;align-items:center;gap:10px;flex-wrap:wrap;font-size:13px;color:#a1a1aa;min-height:30px;');
  status.setAttribute('data-vidbee-status', '');
  status.setAttribute('role', 'status');
  status.setAttribute('aria-live', 'polite');
  const statusIcon = el('span', 'display:inline-flex;');
  const statusText = el('span', '');
  const statusBtn = el('button', `display:none;padding:5px 12px;border-radius:10px;font-size:12px;font-weight:700;background:${LIME};color:#000;border:0;cursor:pointer;`);
  statusBtn.type = 'button';
  statusBtn.setAttribute('data-vidbee-status-action', '');
  status.append(statusIcon, statusText, statusBtn);

  // Toolbar: filter chips on the left, sources and Add URL on the right, as on VidBee's Home.
  const bar = el('div', 'display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;');
  const chips = el('div', 'display:flex;gap:8px;');
  const chip = (action, on) => control('button', `display:inline-flex;align-items:center;gap:6px;padding:5px 12px;border-radius:999px;font-size:13px;cursor:pointer;border:1px solid ${on ? '#3f3f46' : '#27272a'};background:${on ? '#18181b' : 'transparent'};color:${on ? '#fff' : '#a1a1aa'};`, action);
  chips.append(withIcon(chip('filter-all', true), 'layers', 'All', 14), withIcon(chip('filter-active'), 'download', 'Active', 14), withIcon(chip('filter-completed'), 'history', 'Completed', 14));
  const right = el('div', 'display:flex;align-items:center;gap:8px;');
  const sources = withIcon(control('button', 'display:inline-flex;align-items:center;gap:6px;padding:6px 12px;border-radius:10px;border:1px solid #27272a;background:transparent;color:#a1a1aa;font-size:13px;cursor:pointer;', 'sources'), 'filter', 'All sources', 14);
  sources.insertAdjacentHTML('beforeend', svg(ICONS.chevron, 14));
  const addUrl = withIcon(control('button', `display:inline-flex;align-items:center;gap:6px;padding:7px 14px;border-radius:10px;border:1px solid #3f3f46;border-left:2px solid ${LIME};background:transparent;color:#fff;font-weight:700;font-size:14px;cursor:pointer;`, 'add-url'), 'plus', 'Add URL', 16);
  right.append(sources, addUrl);
  bar.append(chips, right);

  // Enter Video URL: link, type, quality and Download in one row.
  const ingest = el('div', 'display:flex;flex-direction:column;gap:12px;padding:18px;border-radius:16px;background:#0e0e10;border:1px solid #1f1f23;');
  ingest.appendChild(el('div', 'font-size:12px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;color:#a1a1aa;', 'Enter Video URL'));
  const row = el('div', 'display:flex;gap:8px;flex-wrap:wrap;align-items:stretch;');
  const url = el('input', 'flex:1 1 260px;min-width:0;padding:10px 12px;border-radius:10px;border:1px solid #27272a;background:#000;color:#fff;font-size:14px;cursor:pointer;');
  url.type = 'text';
  url.readOnly = true;
  url.placeholder = 'Paste a video link from YouTube, TikTok, Instagram or 1000+ sites';
  url.setAttribute('aria-label', 'Video URL');
  url.setAttribute('data-vidbee-action', 'url');
  url.addEventListener('click', () => onAction('url'));
  url.addEventListener('paste', (e) => { e.preventDefault(); onAction('paste'); });
  url.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); onAction('url'); } });
  const paste = withIcon(control('button', 'display:inline-flex;align-items:center;gap:6px;padding:0 12px;border-radius:10px;border:1px solid #27272a;background:#18181b;color:#e4e4e7;font-size:13px;cursor:pointer;', 'paste'), 'paste', 'Paste', 14);
  const picker = (text, action, label) => {
    const b = control('button', 'display:inline-flex;align-items:center;gap:8px;padding:0 12px;border-radius:10px;border:1px solid #27272a;background:#000;color:#e4e4e7;font-size:13px;cursor:pointer;', action, label);
    b.appendChild(el('span', '', text));
    b.insertAdjacentHTML('beforeend', svg(ICONS.chevron, 14));
    return b;
  };
  const type = picker('Video', 'type', 'Download type: Video');
  const quality = picker('Best (≤4K)', 'quality', 'Preferred quality: Best (≤4K)');
  const go = withIcon(control('button', `display:inline-flex;align-items:center;gap:6px;padding:10px 16px;border-radius:10px;border:0;background:${LIME};color:#000;font-weight:700;font-size:14px;cursor:pointer;`, 'download'), 'download', 'Download', 16);
  row.append(url, paste, type, quality, go);
  ingest.appendChild(row);
  const opts = el('div', 'display:flex;gap:16px;flex-wrap:wrap;font-size:12px;color:#71717a;');
  const optBtn = (text, action) => {
    const b = control('button', 'background:none;border:0;padding:0;color:#a1a1aa;font-size:12px;cursor:pointer;text-decoration:underline;text-underline-offset:3px;', action);
    b.textContent = text;
    return b;
  };
  opts.append(optBtn('One-Click Download', 'one-click'), optBtn('Download Playlist', 'playlist'), optBtn('Transcribe & subtitles', 'transcribe'));
  ingest.appendChild(opts);

  // The empty Download Queue, with VidBee's own empty-state words.
  const empty = el('div', 'display:flex;flex-direction:column;align-items:center;justify-content:center;gap:10px;padding:48px 16px;border-radius:16px;border:1px dashed #27272a;text-align:center;');
  const emptyIcon = el('div', 'color:#71717a;');
  emptyIcon.insertAdjacentHTML('beforeend', svg(ICONS.history, 36));
  empty.append(
    emptyIcon,
    el('div', 'font-size:15px;font-weight:600;color:#e4e4e7;', 'No items found'),
    el('div', 'max-width:440px;font-size:13px;color:#a1a1aa;', 'Paste a link to download, or drop a media file to transcribe it on SmartVid’s servers—then summarize, translate, or ask AI.'),
  );
  const queue = el('div', 'display:flex;flex-direction:column;gap:10px;');
  queue.append(el('div', 'font-size:13px;font-weight:600;color:#a1a1aa;', 'Download Queue'), empty);

  main.append(status, bar, ingest, queue);
  root.append(side, main);

  /** Sets the status line: tone 'muted' | 'busy' | 'locked' | 'error', its text, and an optional { label, onClick } button. */
  root.setStatus = (tone, text, button) => {
    status.setAttribute('data-tone', tone);
    status.style.color = tone === 'error' ? '#fca5a5' : '#a1a1aa';
    statusIcon.replaceChildren();
    if (tone === 'locked') statusIcon.insertAdjacentHTML('beforeend', svg(ICONS.lock, 14));
    else if (tone === 'busy') statusIcon.appendChild(el('span', `width:8px;height:8px;border-radius:999px;background:${LIME};display:inline-block;`));
    statusText.textContent = text;
    if (button) {
      statusBtn.textContent = button.label;
      statusBtn.onclick = button.onClick;
      statusBtn.style.display = '';
    } else {
      statusBtn.onclick = null;
      statusBtn.style.display = 'none';
    }
  };
  return root;
}

export function MediaHubPage({ clerkWait } = {}) {
  const container = document.createElement('div');
  container.className = 'w-full h-full flex flex-col overflow-hidden bg-app-bg';
  mountStudioChrome(container, { currentRoute: 'media-hub' });

  // Action row above the downloader: Video Pages. (The "Starting…" note is the preview's own status line below.)
  const actions = document.createElement('div');
  actions.className = 'flex items-center justify-end gap-2 px-4 py-2 border-b border-white/5 shrink-0';
  actions.appendChild(createStudioVideoPagesButton({ studioId: 'media-hub' }));
  container.appendChild(actions);

  const base = backendBase();
  let iframe = null;
  let iframeUser = ''; // the account the open SmartVidDownloader belongs to
  // Dev only: VITE_VIDBEE_DEV_URL (e.g. http://127.0.0.1:3300/) embeds a local VidBee server directly, skipping the gate.
  // Also requires the app itself to be on localhost, so a dev build that ends up deployed never bypasses the gate.
  const onLocalhost = typeof location !== 'undefined' && ['localhost', '127.0.0.1'].includes(location.hostname);
  const devUrl = import.meta.env.DEV && onLocalhost ? import.meta.env.VITE_VIDBEE_DEV_URL : '';

  // What the page is doing: 'checking' (who is this?), 'starting' (a buyer's session is opening), 'locked' (no purchase
  // yet, or signed out), 'error' (a buyer's session failed) or 'live' (the real app is showing).
  let mode = 'checking';
  let left = false; // set by cleanup: a session that finishes after the page is gone changes nothing
  // Aborted by cleanup, so a session request still retrying after the page is gone stops instead of setting the gate cookie.
  const pageAbort = new AbortController();
  let panel = null; // the OpenGrab downloader, once mounted (it owns job watchers that cleanup must stop)
  // After a purchase the next session request needs a fresh token, because the paid flag (sv_paid) is minted into it.
  let refreshToken = false;

  const clerkNow = () => globalThis.window?.Clerk;
  const signedIn = () => !!clerkNow()?.user;
  const userId = () => clerkNow()?.user?.id || '';

  const unlock = async () => {
    const { default: UpgradePrompt } = await import('./UpgradePrompt.js');
    const paid = await UpgradePrompt({ feature: 'SmartVidDownloader' });
    if (paid && !left) startFresh();
  };

  // Any click on the preview: unlock when locked, try again after a problem, otherwise just say it is on its way.
  const onAction = () => {
    if (left) return;
    if (mode === 'locked') { unlock(); return; }
    if (mode === 'error') { start(); return; }
    if (mode === 'starting') preview.setStatus('busy', 'Almost there — SmartVidDownloader is starting…');
    else preview.setStatus('muted', 'One moment — checking your access…');
  };
  const preview = buildPreview({ onAction });
  preview.setStatus('muted', 'Loading SmartVidDownloader…');
  container.appendChild(preview);

  // The OpenGrab panel belongs to the account that opened it: closed (watchers stopped) on sign-out or a change of account.
  let panelUser = '';
  const dropPanel = () => {
    if (!panel) return;
    panel.cleanup?.();
    panel.replaceWith(preview);
    panel = null;
    panelUser = '';
  };
  // Back to the preview from the real app.
  const showPreview = () => {
    if (iframe) { iframe.replaceWith(preview); iframe = null; iframeUser = ''; }
    dropPanel();
  };
  const showStarting = (text = 'Starting SmartVidDownloader…') => {
    mode = 'starting';
    preview.removeAttribute('data-vidbee-locked');
    preview.setStatus('busy', text);
  };
  // Not signed in, or signed in without SmartVideo full access: the preview with one way in, never an error or a sign-in page.
  const showLocked = (isSignedIn) => {
    mode = 'locked';
    showPreview();
    preview.setAttribute('data-vidbee-locked', isSignedIn ? 'upgrade' : 'signin');
    preview.setStatus(
      'locked',
      isSignedIn ? 'Preview — unlock SmartVidDownloader to download' : 'Preview — sign in or unlock SmartVidDownloader to download',
      { label: 'Unlock', onClick: unlock },
    );
  };
  // A buyer whose session failed: still the preview, with the reason and Retry.
  const showError = (message) => {
    mode = 'error';
    showPreview();
    preview.removeAttribute('data-vidbee-locked');
    preview.setStatus('error', message || 'SmartVidDownloader could not start.', { label: 'Retry', onClick: () => start() });
  };
  const showFrame = (src) => {
    mode = 'live';
    iframeUser = userId();
    if (iframe) { iframe.src = src; return; }
    // Light / Dark / System is switched inside VidBee itself (title-bar button, or Settings → Theme).
    iframe = document.createElement('iframe');
    iframe.src = src;
    iframe.title = 'SmartVidDownloader';
    iframe.style.cssText = 'flex:1;min-height:0;border:none;width:100%;';
    iframe.setAttribute('allow', 'clipboard-write; fullscreen');
    preview.replaceWith(iframe);
  };

  // Signing in (from the upgrade screen or anywhere else), signing out or buying later is picked up without a reload.
  let stopListening = null;
  // Only a new sign-in, a sign-out or a new purchase is worth acting on; Clerk also fires on routine token refreshes.
  const who = (c = clerkNow()) => (c?.user ? `${c.user.id}:${hasPaidAccess(c)}` : '');
  let seen = who();
  const onClerk = () => {
    const now = who();
    if (now === seen || left) return;
    seen = now;
    if (!now) { showLocked(false); return; } // signed out: the app closes, the preview stays
    // Another account: never leave the previous account's downloads on screen (the same account buying keeps its panel).
    const other = userId();
    if ((panel && other !== panelUser) || (iframe && other !== iframeUser)) { showPreview(); mode = 'checking'; }
    startFresh();
  };
  const subscribe = (c) => {
    if (stopListening || !c?.addListener) return;
    try { stopListening = c.addListener(onClerk) || null; } catch { /* Clerk not ready */ }
  };
  subscribe(clerkNow());
  // Clerk can load later than the page on a slow connection: keep looking, quietly, until it appears, the page closes,
  // or 10 minutes pass.
  if (!stopListening) {
    (async () => {
      const until = Date.now() + 10 * 60 * 1000;
      while (!left && !stopListening && Date.now() < until) {
        await new Promise((r) => setTimeout(r, 2000));
        const late = clerkNow();
        if (!late || left) continue;
        subscribe(late);
        onClerk();
        return;
      }
    })();
  }

  // One session request at a time: the gate page's Reconnect button, the embedded app's reconnect message and Retry can
  // all fire together; later calls share the running one instead of racing it (and creating duplicate iframes).
  let inFlight = null;
  let rerun = false; // access changed while a request was running: ask again, with a fresh token, once it finishes
  const run = async (retried = false) => {
    let forced = false;
    let runUser = null; // the account this run opens a session for; a different account by the end discards the result
    let unverified = false; // the token's purchase check failed, so a refusal means "try again", not "buy"
    // The account changed while this run was waiting: drop the result and ask again for the account signed in now.
    const accountChanged = () => {
      if (runUser === null || userId() === runUser) return false;
      refreshToken = true;
      rerun = true;
      return true;
    };
    try {
      // OpenGrab downloader (feature-flagged on the backend). Off by default: the VidBee iframe below stays the downloader.
      if (panel) { mode = 'live'; return; } // already mounted: keep it (a second panel would leak the first one's watchers)
      if (!iframe && !devUrl && await mediaDownload.isEnabled()) {
        if (left || panel) return;
        const { MediaDownloader } = await import('./media-download/MediaDownloader.js');
        if (left || panel) return;
        panel = MediaDownloader({ importFile: uploadToContentLibrary });
        panelUser = userId();
        mode = 'live';
        preview.replaceWith(panel);
        return;
      }
      if (devUrl) { showFrame(frameUrl(devUrl)); return; }
      const clerk = await whenClerkReady(clerkWait);
      if (left) return;
      subscribe(clerk);
      // This run reads access as it is now, so a change Clerk reported before this point needs no second run.
      seen = who(clerk || undefined);
      rerun = false;
      runUser = userId();
      if (clerk && !clerk.user) { showLocked(false); return; }
      // A buyer sees "Starting…"; someone who has not bought sees the locked preview at once while the gate double-checks.
      if (!iframe && clerk?.user) {
        if (hasPaidAccess(clerk)) showStarting();
        else showLocked(true);
      }
      forced = refreshToken;
      const token = await accessToken(forced ? { forceRefresh: true } : undefined);
      refreshToken = false;
      if (left || accountChanged()) return;
      if (!token) {
        if (!signedIn()) { showLocked(false); return; }
        // Signed in but no token (the exchange failed or could not be reached): a problem to retry, not a sign-in.
        throw new Error('SmartVidDownloader could not confirm your sign-in. Try again in a moment.');
      }
      unverified = await paidCheckFailed();
      // The gate scales to zero when idle, so the first request can wait on a cold start; say so rather than failing.
      await openVidbeeSession({
        base,
        token,
        signal: pageAbort.signal,
        onWaiting: () => {
          if (left || iframe || mode === 'locked') return;
          showStarting('Starting SmartVidDownloader… this can take up to a minute after a quiet period.');
        },
      });
      if (left) return; // the person left the page while the gate was waking
      if (clerkNow()?.loaded && !signedIn()) { showLocked(false); return; } // signed out while it was starting
      if (accountChanged()) return; // another account signed in while it was starting: that session is not theirs
      showFrame(frameUrl(`${base}/vidbee/?brand=remix`));
    } catch (e) {
      // A token cached before the purchase check shipped (or before a purchase) does not say the person paid, so ask
      // for a fresh one once before telling a buyer to buy.
      if (e?.upgrade && !forced && !retried && !left) { refreshToken = true; return run(true); }
      if (left || accountChanged()) return;
      // The purchase could not be checked (not "has not bought"): offer Retry rather than the purchase prompt.
      if (e?.upgrade && unverified) { showError('SmartVidDownloader could not confirm your purchase just now. Try again in a moment.'); return; }
      if (e?.upgrade) { showLocked(true); return; }
      // Someone who has not bought can't use the app whatever went wrong: offer the way in rather than a Retry.
      const c = clerkNow();
      if (c?.user && !hasPaidAccess(c)) showLocked(true);
      else showError(e?.message);
    }
  };
  const start = () => {
    if (!inFlight) {
      inFlight = run().finally(() => {
        inFlight = null;
        if (rerun && !left) { rerun = false; start(); }
      });
    }
    return inFlight;
  };
  // Access changed (signed in, bought): ask again with a fresh token, after any request that is already running.
  function startFresh() {
    refreshToken = true;
    if (inFlight) { rerun = true; return inFlight; }
    return start();
  }
  start();

  // The gate's error page (expired 8-hour session, service down) has a Reconnect button that posts this message; the embedded
  // app posts it too when an API call gets the gate's 401/502 (X-SmartVid-Reconnect, see apps/vidbee/brand/rebrand.mjs).
  const onMessage = (e) => {
    if (iframe && e.source === iframe.contentWindow && e.data?.type === 'smartviddownloader:reconnect') start();
  };
  window.addEventListener('message', onMessage);
  container.cleanup = () => {
    left = true;
    pageAbort.abort();
    stopListening?.();
    panel?.cleanup?.();
    window.removeEventListener('message', onMessage);
  };

  return container;
}

export default MediaHubPage;
