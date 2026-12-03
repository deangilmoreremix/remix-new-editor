// SmartVidDownloader (formerly Media Hub) — hosts the vendored upstream VidBee web app (apps/vidbee) in an iframe.
// Like BrandStudioIframe this is a shell: all download / queue / RSS / transcription UI is upstream's.
// Access: the backend gate (backend/services/vidbeeProxy.js) issues a short-lived cookie to buyers of SmartVideo full access.
// Visitors and signed-in users who have not bought see an inline note with Sign in / Unlock, never an error.
import { mountStudioChrome } from '../lib/studioChrome.js';
import { mediaDownload } from '../lib/mediaDownloadClient.js';
import { uploadToContentLibrary } from '../lib/contentLibrary.js';
import { openVidbeeSession } from '../lib/vidbeeSession.js';
import { hasPaidAccess } from '../lib/clerkEntitlements.js';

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

// The frame learns our origin from ?parent= so its reconnect message is sent only to us, never to '*'.
const frameUrl = (url) => {
  const u = new URL(url, window.location.href);
  u.searchParams.set('parent', window.location.origin);
  return u.toString();
};

export function MediaHubPage() {
  const container = document.createElement('div');
  container.className = 'w-full h-full flex flex-col overflow-hidden bg-app-bg';
  mountStudioChrome(container, { currentRoute: 'media-hub' });

  const note = document.createElement('div');
  note.className = 'flex-1 flex items-center justify-center text-center p-8 text-sm';
  note.style.color = '#a1a1aa';
  note.textContent = 'Starting SmartVidDownloader…';
  container.appendChild(note);

  const base = backendBase();
  let iframe = null;
  // Dev only: VITE_VIDBEE_DEV_URL (e.g. http://127.0.0.1:3300/) embeds a local VidBee server directly, skipping the gate.
  // Also requires the app itself to be on localhost, so a dev build that ends up deployed never bypasses the gate.
  const onLocalhost = typeof location !== 'undefined' && ['localhost', '127.0.0.1'].includes(location.hostname);
  const devUrl = import.meta.env.DEV && onLocalhost ? import.meta.env.VITE_VIDBEE_DEV_URL : '';

  const showError = (message) => {
    if (iframe) { iframe.replaceWith(note); iframe = null; }
    note.replaceChildren();
    note.style.color = '#ef4444';
    const box = document.createElement('div');
    box.className = 'flex flex-col items-center gap-3';
    const text = document.createElement('div');
    text.textContent = message;
    const retry = document.createElement('button');
    retry.type = 'button';
    retry.textContent = 'Retry';
    retry.className = 'px-4 py-2 rounded-xl text-sm font-bold';
    retry.style.cssText = 'background:#d9ff00;color:#000;border:0;cursor:pointer;';
    retry.onclick = () => start();
    box.append(text, retry);
    note.appendChild(box);
  };

  // Not signed in, or signed in without SmartVideo full access: offer the way in instead of an error. The upgrade
  // screen signs visitors in or shows the plans; after a purchase the next session request needs a fresh token, because
  // the paid flag (sv_paid) is minted into it.
  let refreshToken = false;
  let locked = false;
  // Signing in (from the Sign in button or anywhere else) or buying later is picked up without a reload.
  let stopListening = null;
  try {
    // Only a new sign-in or a new purchase is worth asking again; Clerk also fires on routine token refreshes.
    const who = () => { const c = globalThis.window?.Clerk; return c?.user ? `${c.user.id}:${hasPaidAccess(c)}` : ''; };
    let seen = who();
    stopListening = globalThis.window?.Clerk?.addListener?.(() => {
      const now = who();
      if (now === seen) return;
      seen = now;
      if (locked && !left && now) { refreshToken = true; start(); }
    }) || null;
  } catch { /* Clerk not ready */ }
  const showLocked = (signedIn) => {
    locked = true;
    if (iframe) { iframe.replaceWith(note); iframe = null; }
    note.replaceChildren();
    note.style.color = '#a1a1aa';
    const box = document.createElement('div');
    box.className = 'flex flex-col items-center gap-3 max-w-md';
    box.setAttribute('data-vidbee-locked', signedIn ? 'upgrade' : 'signin');
    const title = document.createElement('div');
    title.className = 'text-base font-bold text-white';
    title.textContent = 'SmartVidDownloader';
    const text = document.createElement('div');
    text.textContent = signedIn
      ? 'Download, transcribe and save videos from YouTube and 1000+ sites. It is part of SmartVideo full access.'
      : 'Download, transcribe and save videos from YouTube and 1000+ sites. Sign in with SmartVideo full access to use it.';
    const unlock = document.createElement('button');
    unlock.type = 'button';
    unlock.textContent = signedIn ? 'Unlock' : 'Sign in';
    unlock.className = 'px-4 py-2 rounded-xl text-sm font-bold';
    unlock.style.cssText = 'background:#d9ff00;color:#000;border:0;cursor:pointer;';
    unlock.onclick = async () => {
      const { default: UpgradePrompt } = await import('./UpgradePrompt.js');
      const paid = await UpgradePrompt({ feature: 'SmartVidDownloader' });
      if (paid) { refreshToken = true; start(); }
    };
    box.append(title, text, unlock);
    note.appendChild(box);
  };

  // One session request at a time: the gate page's Reconnect button, the embedded app's reconnect message and Retry can
  // all fire together; later calls share the running one instead of racing it (and creating duplicate iframes).
  let inFlight = null;
  let left = false; // set by cleanup: a session that finishes after the page is gone changes nothing
  const run = async (retried = false) => {
    locked = false;
    let forced = false;
    try {
      // OpenGrab downloader (feature-flagged on the backend). Off by default: the VidBee iframe below stays the downloader.
      if (!iframe && !devUrl && await mediaDownload.isEnabled()) {
        const { MediaDownloader } = await import('./media-download/MediaDownloader.js');
        const panel = MediaDownloader({ importFile: uploadToContentLibrary });
        note.replaceWith(panel);
        container.cleanup = () => { left = true; stopListening?.(); panel.cleanup?.(); window.removeEventListener('message', onMessage); };
        return;
      }
      if (devUrl) {
        if (iframe) { iframe.src = frameUrl(devUrl); return; }
        iframe = document.createElement('iframe');
        iframe.src = frameUrl(devUrl);
        iframe.title = 'SmartVidDownloader';
        iframe.style.cssText = 'flex:1;min-height:0;border:none;width:100%;';
        note.replaceWith(iframe);
        return;
      }
      if (!iframe) {
        note.style.color = '#a1a1aa';
        note.textContent = 'Starting SmartVidDownloader…';
      }
      forced = refreshToken;
      const token = await accessToken(forced ? { forceRefresh: true } : undefined);
      refreshToken = false;
      if (!token) { showLocked(false); return; }
      // The gate scales to zero when idle, so the first request can wait on a cold start; say so rather than failing.
      await openVidbeeSession({
        base,
        token,
        onWaiting: () => {
          if (left) return;
          if (!iframe) note.textContent = 'Starting SmartVidDownloader… this can take up to a minute after a quiet period.';
        },
      });
      if (left) return; // the person left the page while the gate was waking
      if (iframe) { iframe.src = frameUrl(`${base}/vidbee/?brand=remix`); return; }
      // Light / Dark / System is switched inside VidBee itself (title-bar button, or Settings → Theme).
      iframe = document.createElement('iframe');
      iframe.src = frameUrl(`${base}/vidbee/?brand=remix`);
      iframe.title = 'SmartVidDownloader';
      iframe.style.cssText = 'flex:1;min-height:0;border:none;width:100%;';
      iframe.setAttribute('allow', 'clipboard-write; fullscreen');
      note.replaceWith(iframe);
    } catch (e) {
      // A token cached before the purchase check shipped (or before a purchase) does not say the person paid, so ask
      // for a fresh one once before telling a buyer to buy.
      if (e?.upgrade && !forced && !retried && !left) { refreshToken = true; return run(true); }
      if (left) return;
      if (e?.upgrade) showLocked(true);
      else showError(e.message);
    }
  };
  const start = () => {
    if (!inFlight) inFlight = run().finally(() => { inFlight = null; });
    return inFlight;
  };
  start();

  // The gate's error page (expired 8-hour session, service down) has a Reconnect button that posts this message; the embedded
  // app posts it too when an API call gets the gate's 401/502 (X-SmartVid-Reconnect, see apps/vidbee/brand/rebrand.mjs).
  const onMessage = (e) => {
    if (iframe && e.source === iframe.contentWindow && e.data?.type === 'smartviddownloader:reconnect') start();
  };
  window.addEventListener('message', onMessage);
  container.cleanup = () => { left = true; stopListening?.(); window.removeEventListener('message', onMessage); };

  return container;
}

export default MediaHubPage;
