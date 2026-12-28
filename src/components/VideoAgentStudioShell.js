// SmartChat (OpenChatCut) — integration shell.
//
// This module is the *only* SmartVideo-side surface for the new
// `video-agent-studio` route. It embeds the complete OpenChatCut
// application running under `apps/video-agent-studio/` as an iframe.
//
// Design contract (Phase 4, post-clarification):
//
//  1. The shell does NOT integrate OpenChatCut with SmartVideo's
//     project state, media store, generation adapter, credit
//     ledger, event bus, or any other SmartVideo backend system.
//     Its one tie is sign-in: on a deployed site the frame address
//     and a one-use token come from /api/smartcut/session (paid
//     users only), and the hosted editor is paused when nobody is
//     using it.
//  2. The shell does NOT mutate the upstream OpenChatCut source.
//     The studio is shipped as a `git subtree` at
//     `apps/video-agent-studio/`. Subtree updates
//     (see `npm run update:video-agent-studio-subtree`) must work
//     cleanly against this branch.
//  3. The shell does NOT pass any timeline, media, project,
//     generation, or export commands across the iframe boundary.
//  4. The shell only displays SmartVideo-branded chrome (header,
//     page title, loading splash, message panel and its button) and
//     waits for an *optional* readiness handshake (`studio.ready`)
//     from the OpenChatCut application. If the handshake is not
//     used, the shell simply waits for the iframe to finish loading
//     and then reveals it.
//
// See docs/video-agent/ARCHITECTURE.md and
// docs/video-agent/OPENCHATCUT-MIGRATION.md for the full
// architecture.

import { mountStudioChrome } from '../lib/studioChrome.js';
import { createEditorBanner } from '../lib/thumbnails.js';
import { openUpgradePrompt } from '../lib/clerkEntitlements.js';
import { ensureClerkLoaded } from '../lib/clerkInit.js';
import { rememberSmartcutSession, smartcutUserChanged } from '../lib/smartcutSession.js';

// Dev port for OpenChatCut. The root SmartVideo dev server binds
// 3100; ai-vfx uses 3000; this uses 5199 to keep them distinct.
// VITE_VIDEO_AGENT_STUDIO_URL overrides it, in local development only.
const DEFAULT_DEV_URL = 'http://localhost:5199/';
const SESSION_ENDPOINT = '/api/smartcut/session';
// The hosted editor's server sleeps when no page asks it for anything, so a page nobody is using lets go of it.
const HIDDEN_PAUSE_MS = 5 * 60_000;
const IDLE_PAUSE_MS = 15 * 60_000;
const PAUSE_CHECK_MS = 10_000;
const INPUT_EVENTS = ['pointerdown', 'pointermove', 'keydown', 'wheel', 'touchstart'];

// User-facing branding strings for the SmartVideo Video Agent Studio 2.
export const VIDEO_AGENT_STUDIO_BRAND = Object.freeze({
  productName: 'SmartChat',
  shortName: 'SmartChat',
  tagline: 'Edit complete videos by chatting with an AI agent',
  pageTitle: 'SmartChat — SmartVideo',
  headerSubtitle: 'AI video editor · powered by OpenChatCut',
  splashLoadingText: 'Loading SmartChat…',
  // Shown when a SmartChat address is configured but the page did not load.
  splashErrorTitle: 'SmartChat did not load',
  splashErrorBody: 'The editor did not respond. Check your connection and try again.',
  // Shown when the editor is not set up on this site yet.
  unavailableTitle: 'SmartChat is not available yet',
  unavailableBody: 'The editor is not connected to this site yet. Please check back soon.',
  // Local development only (never shown on a deployed site).
  splashErrorCommand: 'npm run dev:video-agent-studio',
  signInTitle: 'Sign in to use SmartChat',
  signInBody: 'Your projects and media are kept under your SmartVideo account.',
  signInLabel: 'Sign in',
  lockedTitle: 'SmartChat is included with SmartVideo full access',
  lockedBody: 'Unlock full access to edit videos with SmartChat.',
  unlockLabel: 'Unlock',
  pausedTitle: 'SmartCut is paused',
  pausedLabel: 'Resume',
  retryLabel: 'Retry',
  backLabel: 'Back to SmartVideo',
});

const IS_DEV = typeof import.meta !== 'undefined' && !!import.meta.env?.DEV;

// Local development frames this directly. A deployed site never does: its address comes from the session endpoint.
function devStudioUrl() {
  const configured = (typeof import.meta !== 'undefined' && import.meta.env?.VITE_VIDEO_AGENT_STUDIO_URL)
    || (typeof window !== 'undefined' && window.__VIDEO_AGENT_STUDIO_URL__) || DEFAULT_DEV_URL;
  const url = configured.toString();
  return url.endsWith('/') ? url : `${url}/`;
}

/** An editor address we may frame: https, or http on localhost. Returns its origin, else ''. */
function editorOriginOf(url) {
  try {
    const u = new URL(url);
    const local = u.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(u.hostname);
    return u.protocol === 'https:' || local ? u.origin : '';
  } catch {
    return '';
  }
}

async function loadedClerk() {
  try {
    return await ensureClerkLoaded();
  } catch {
    return null;
  }
}

/**
 * Build the SmartVideo-branded chrome wrapper around the OpenChatCut
 * iframe.
 *
 * The chrome handles:
 *   - header (product name + tagline)
 *   - loading splash
 *   - message panel: sign in, unlock, not set up, did not load, paused
 *   - back navigation into SmartVideo
 *   - cleanup of the postMessage listener when the route closes
 *
 * The inner editor retains its own complete OpenChatCut UI; the
 * chrome does not attempt to replicate or alter the editor.
 */
export function VideoAgentStudioShell({ initialProjectId } = {}) {
  const container = document.createElement('div');
  container.className =
    'studio-short-scroll w-full flex flex-col items-stretch justify-stretch bg-app-bg relative overflow-hidden';
  container.dataset.route = 'smartchat';
  // The app shell grows to the sidebar's height; pin the editor to the viewport (same as the other embedded studios).
  const fit = () => {
    const bar = document.querySelector('#app > header, header');
    const top = bar ? Math.round(bar.getBoundingClientRect().height) : 56;
    container.style.height = `calc(100dvh - ${top}px)`;
    container.style.position = 'sticky';
    container.style.top = `${top}px`;
  };
  fit();
  requestAnimationFrame(fit);
  window.addEventListener('resize', fit);
  window.addEventListener('sv:chrome-changed', fit);
  mountStudioChrome(container, { currentRoute: 'smartchat' });

  // ---- Header: the standard studio banner (AI artwork + title), the same as the other full-page studios (see createEditorBanner) ----
  // It carries the page's h1. The editor in the frame has its own navigation; the side menu is the way back into SmartVideo.
  const header = createEditorBanner('smartchat', VIDEO_AGENT_STUDIO_BRAND.productName, VIDEO_AGENT_STUDIO_BRAND.tagline);
  header.classList.add('pb-3');
  container.appendChild(header);

  // ---- Iframe area ----
  const stage = document.createElement('div');
  stage.className = 'flex-1 min-h-0 relative';
  stage.style.cssText = 'position:relative;flex:1 1 auto;min-height:0;';

  const splash = document.createElement('div');
  splash.id = 'va-splash';
  splash.className =
    'absolute inset-0 flex items-center justify-center bg-app-bg';
  splash.innerHTML = `
    <div class="text-center max-w-md p-6">
      <div class="w-10 h-10 border-2 border-primary border-t-transparent rounded-full animate-spin mx-auto mb-4"></div>
      <p class="text-sm text-secondary">${VIDEO_AGENT_STUDIO_BRAND.splashLoadingText}</p>
    </div>
  `;
  stage.appendChild(splash);

  const iframe = document.createElement('iframe');
  iframe.id = 'va-iframe';
  iframe.title = VIDEO_AGENT_STUDIO_BRAND.productName;
  iframe.setAttribute('allow', 'clipboard-write fullscreen camera; microphone; autoplay');
  // The sandbox deliberately allows only what the OpenChatCut
  // application needs to run as its own application: scripts,
  // same-origin, forms, downloads, and popups that can escape the
  // sandbox. It does NOT allow top-level navigation; SmartVideo
  // navigation stays outside the iframe.
  iframe.setAttribute(
    'sandbox',
    'allow-scripts allow-same-origin allow-forms allow-popups allow-popups-to-escape-sandbox allow-downloads',
  );
  iframe.style.cssText =
    'position:absolute;inset:0;width:100%;height:100%;border:0;background:#050505;opacity:0;transition:opacity .3s ease-in;';
  stage.appendChild(iframe);

  container.appendChild(stage);

  // ---- Message panel (anything that is not the editor itself) ----
  const panel = document.createElement('div');
  panel.id = 'va-error';
  panel.className = 'absolute inset-0 hidden flex-col items-center justify-center bg-app-bg text-center p-6';
  panel.setAttribute('role', 'status');
  stage.appendChild(panel);

  let closed = false;
  let framed = false; // whether the editor is (being) loaded in the frame
  let ticket = 0; // the latest open; anything older is thrown away
  let editorOrigin = '';
  let sessionUser = ''; // whose editor session is in the frame
  let waitingFor = ''; // 'signin' while the panel asks the viewer to sign in
  let refused = ''; // who was asked to sign in: nothing is asked of the server again until this changes
  let revealed = false;
  let token = ''; // for the editor's sign-in page, which is in the frame first and asks for it
  let signingIn = false; // until that page has said that the editor comes next
  let healthPing = null;
  let readyTimeout = null;
  let busy = false;
  let lastInput = Date.now();
  let hiddenSince = null;

  const clearTimers = () => {
    window.clearTimeout(healthPing);
    window.clearTimeout(readyTimeout);
  };

  /** Takes the editor out of the frame (or keeps it out). */
  const unframe = () => {
    ticket += 1;
    clearTimers();
    framed = false;
    busy = false;
    token = '';
    iframe.style.opacity = '0';
    if (iframe.getAttribute('src')) iframe.src = 'about:blank';
  };

  const showPanel = ({ title, body = '', action, detail = '' }) => {
    splash.remove();
    panel.innerHTML = `
      <div class="max-w-lg w-full">
        <h2 class="text-xl font-black text-white mb-2">${title}</h2>
        <p class="text-sm text-secondary mb-6">${body}</p>
        ${detail}
        <div class="flex items-center justify-center gap-3">
          ${action ? `<button id="${action.id}" type="button" class="btn-primary-modern text-sm">${action.label}</button>` : ''}
        </div>
      </div>
    `;
    if (action) panel.querySelector('button').addEventListener('click', action.run);
    panel.classList.remove('hidden');
    panel.classList.add('flex');
  };

  const showSplash = () => {
    stage.insertBefore(splash, iframe);
    panel.classList.add('hidden');
    panel.classList.remove('flex');
  };

  const failed = () => {
    unframe();
    showPanel({
      title: VIDEO_AGENT_STUDIO_BRAND.splashErrorTitle,
      body: VIDEO_AGENT_STUDIO_BRAND.splashErrorBody,
      detail: IS_DEV ? `<code class="block text-xs bg-black/40 border border-white/10 rounded-md p-3 text-left text-white/70 mb-2">${VIDEO_AGENT_STUDIO_BRAND.splashErrorCommand}</code>
        <p class="text-xs text-white/40 mb-6 break-all">${escapeHtml(devStudioUrl())}</p>` : '',
      action: { id: 'va-retry', label: VIDEO_AGENT_STUDIO_BRAND.retryLabel, run: () => open() },
    });
  };

  const identity = (user, session) => (user ? `${user.id}|${session?.id ?? ''}` : '');

  const askSignIn = () => {
    unframe();
    waitingFor = 'signin';
    refused = identity(window.Clerk?.user, window.Clerk?.session);
    showPanel({
      title: VIDEO_AGENT_STUDIO_BRAND.signInTitle,
      body: VIDEO_AGENT_STUDIO_BRAND.signInBody,
      action: {
        id: 'va-signin',
        label: VIDEO_AGENT_STUDIO_BRAND.signInLabel,
        run: () => {
          if (typeof window.Clerk?.openSignIn === 'function') window.Clerk.openSignIn();
          else window.location.assign('/signin');
        },
      },
    });
  };

  async function unlock() {
    if (await openUpgradePrompt(VIDEO_AGENT_STUDIO_BRAND.productName)) open({ afterUpgrade: true });
  }

  const locked = () => {
    showPanel({
      title: VIDEO_AGENT_STUDIO_BRAND.lockedTitle,
      body: VIDEO_AGENT_STUDIO_BRAND.lockedBody,
      action: { id: 'va-unlock', label: VIDEO_AGENT_STUDIO_BRAND.unlockLabel, run: unlock },
    });
  };

  /** `oneUse` is the sign-in token. It never goes into an address: whoever could choose one would sign anybody in as themselves. */
  const frame = (url, oneUse = '') => {
    editorOrigin = editorOriginOf(url);
    token = oneUse;
    signingIn = oneUse !== '';
    framed = true;
    revealed = false;
    busy = false;
    lastInput = Date.now();
    hiddenSince = document.visibilityState === 'hidden' ? lastInput : null;
    // The OpenChatCut routes by URL hash (#/editor/<projectId>, see apps/video-agent-studio/src/app/appShell.ts); with no project
    // the plain address opens its project list. The gate's sign-in page keeps the hash.
    iframe.src = initialProjectId ? `${url}#/editor/${encodeURIComponent(initialProjectId)}` : url;
    // Optional: send a health.ping once. The studio can reply with health.pong; we don't wait for the reply.
    healthPing = window.setTimeout(() => {
      try {
        iframe.contentWindow?.postMessage({ type: 'health.ping', source: 'smartvideo' }, editorOrigin);
      } catch (_) {
        /* ignore */
      }
    }, 1500);
    // If nothing has revealed the iframe after a generous window, never leave the viewer on the spinner alone.
    readyTimeout = window.setTimeout(() => { if (!revealed) failed(); }, 30_000);
  };

  /** Gets the editor's address and loads it. Every Retry and Resume signs in again: the token works once. */
  async function open({ afterUpgrade = false } = {}) {
    unframe();
    waitingFor = '';
    showSplash();
    if (IS_DEV) { frame(devStudioUrl()); return; }
    const mine = ticket;
    const stale = () => closed || mine !== ticket;
    const clerk = await loadedClerk();
    if (stale()) return;
    if (!clerk) { failed(); return; }
    follow(clerk);
    const user = clerk.user?.id;
    if (!user) { askSignIn(); return; }
    // A session left by another account is ended first, so that the two cannot cross.
    await smartcutUserChanged(clerk.user);
    let status = 0;
    let answer = {};
    try {
      const jwt = await clerk.session?.getToken?.();
      if (!jwt) { if (!stale()) askSignIn(); return; }
      const res = await fetch(SESSION_ENDPOINT, { method: 'POST', headers: { Authorization: `Bearer ${jwt}` } });
      status = res.status;
      answer = await res.json().catch(() => ({}));
    } catch {
      /* no answer: the error panel */
    }
    if (stale()) return;
    // Someone else signed in while we were asking: never show them this editor.
    if (clerk.user?.id !== user) { open(); return; }
    if (status === 200 && editorOriginOf(answer.url) && typeof answer.token === 'string' && answer.token) {
      sessionUser = user;
      rememberSmartcutSession(editorOriginOf(answer.url), user);
      frame(answer.url, answer.token);
      return;
    }
    if (status === 401) { askSignIn(); return; }
    if (status === 403) {
      locked();
      // Once: a server that still refuses after a purchase must not open the window over and over.
      if (!afterUpgrade) unlock();
      return;
    }
    if (status === 503 && answer.error === 'not_configured') {
      showPanel({ title: VIDEO_AGENT_STUDIO_BRAND.unavailableTitle, body: VIDEO_AGENT_STUDIO_BRAND.unavailableBody });
      return;
    }
    failed();
  }

  // Sign-out or another account, while the page is open.
  let stopListening = null;
  function follow(clerk) {
    if (stopListening || typeof clerk.addListener !== 'function') return;
    stopListening = () => {};
    const stop = clerk.addListener(({ user, session }) => {
      if (closed || user === undefined) return;
      if (user === null) {
        refused = '';
        if (!waitingFor) { sessionUser = ''; askSignIn(); }
      } else if (waitingFor === 'signin' ? identity(user, session ?? clerk.session) !== refused : sessionUser && user.id !== sessionUser) {
        sessionUser = '';
        open();
      }
    });
    if (typeof stop === 'function') stopListening = stop;
  }

  // ---- Readiness, activity and busy messages ----
  // The shell treats the iframe as "ready" when its load event fires, or on a `studio.ready` / `health.pong` message. It never reads
  // or relays any project, media, generation or export data.
  const reveal = () => {
    if (revealed || !framed || signingIn) return;
    revealed = true;
    splash.remove();
    iframe.style.opacity = '1';
  };

  const onInput = () => { lastInput = Date.now(); };

  const onMessage = (event) => {
    // Only the editor, and only from our own frame.
    if (!framed || event.origin !== editorOrigin || event.source !== iframe.contentWindow) return;
    const data = event.data;
    if (!data || typeof data !== 'object') return;
    if (data.type === 'smartcut.exchange' && token) {
      const once = token;
      token = '';
      iframe.contentWindow.postMessage({ type: 'smartcut.token', token: once }, editorOrigin);
    }
    if (data.type === 'smartcut.signed-in') signingIn = false;
    if (data.type === 'smartcut.refused') { failed(); return; }
    if (data.type === 'studio.ready' || data.type === 'health.pong') reveal();
    if (data.type === 'smartcut.active') onInput();
    if (data.type === 'smartcut.busy') {
      busy = data.busy === true;
      // The result of an export or upload gets the full time to be seen and downloaded.
      if (!busy) {
        onInput();
        if (hiddenSince !== null) hiddenSince = lastInput;
      }
    }
    if (data.type === 'studio.error') {
      console.warn('[SmartChat] studio reported error', data);
    }
  };
  window.addEventListener('message', onMessage);

  iframe.addEventListener('load', () => {
    busy = false; // a new page has no work running; its shim says so again if it starts some
    // The OpenChatCut dev server can take a while to compile the first time. Defer reveal a tick to allow postMessage
    // readiness messages to arrive first.
    const mine = ticket;
    setTimeout(() => { if (mine === ticket) reveal(); }, 100);
  });

  // ---- Pause ----
  const pauseIfUnused = () => {
    if (!framed || busy) return;
    const now = Date.now();
    if ((hiddenSince === null || now - hiddenSince < HIDDEN_PAUSE_MS) && now - lastInput < IDLE_PAUSE_MS) return;
    unframe();
    showPanel({
      title: VIDEO_AGENT_STUDIO_BRAND.pausedTitle,
      action: { id: 'va-resume', label: VIDEO_AGENT_STUDIO_BRAND.pausedLabel, run: () => open() },
    });
  };
  const onVisibility = () => {
    if (document.visibilityState === 'hidden') {
      hiddenSince ??= Date.now();
      return;
    }
    pauseIfUnused(); // a tab the browser froze may not have checked while it was away
    hiddenSince = null;
  };
  const pauseCheck = window.setInterval(pauseIfUnused, PAUSE_CHECK_MS);
  document.addEventListener('visibilitychange', onVisibility);
  for (const type of INPUT_EVENTS) window.addEventListener(type, onInput, { capture: true, passive: true });

  // ---- Cleanup hook for the router ----
  container.cleanup = () => {
    closed = true;
    unframe();
    window.clearInterval(pauseCheck);
    try { stopListening?.(); } catch (_) { /* already gone */ }
    window.removeEventListener('message', onMessage);
    document.removeEventListener('visibilitychange', onVisibility);
    for (const type of INPUT_EVENTS) window.removeEventListener(type, onInput, { capture: true });
    window.removeEventListener('resize', fit);
    window.removeEventListener('sv:chrome-changed', fit);
  };

  open();

  return container;
}

function escapeHtml(s) {
  return String(s)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}
