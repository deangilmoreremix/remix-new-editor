import { goTo } from '../lib/routeUrl.js';
// SmartChat (OpenChatCut) — integration shell.
//
// This module is the *only* SmartVideo-side surface for the new
// `video-agent-studio` route. It embeds the complete OpenChatCut
// application running under `apps/video-agent-studio/` as an iframe.
//
// Design contract (Phase 4, post-clarification):
//
//  1. The shell does NOT integrate OpenChatCut with SmartVideo's
//     auth, project state, media store, generation adapter, credit
//     ledger, event bus, or any other SmartVideo backend system.
//  2. The shell does NOT mutate the upstream OpenChatCut source.
//     The studio is shipped as a `git subtree` at
//     `apps/video-agent-studio/`. Subtree updates
//     (see `npm run update:video-agent-studio-subtree`) must work
//     cleanly against this branch.
//  3. The shell does NOT pass any timeline, media, project,
//     generation, or export commands across the iframe boundary.
//  4. The shell only displays SmartVideo-branded chrome (header,
//     page title, loading splash, error splash, retry button) and
//     waits for an *optional* readiness handshake (`studio.ready`)
//     from the OpenChatCut application. If the handshake is not
//     used, the shell simply waits for the iframe to finish loading
//     and then reveals it.
//
// See docs/video-agent/ARCHITECTURE.md and
// docs/video-agent/OPENCHATCUT-MIGRATION.md for the full
// architecture.

import { mountStudioChrome } from '../lib/studioChrome.js';
import { waitForClerkLoaded } from '../lib/clerkEntitlements.js';

// The deployed editor is behind a sign-in gate: netlify/functions/smartchat-session.mjs gives approved accounts a one-time address.
const SESSION_ENDPOINT = '/.netlify/functions/smartchat-session';
const REAUTH_LIMIT = 3; // per minute, so a broken setup cannot loop

const PROBLEMS = {
  signin: ['Sign in to use SmartChat', 'Sign in to your SmartVideo account, then retry.'],
  not_allowed: ['SmartChat is limited to approved accounts', 'Your account does not have access to SmartChat yet.'],
  not_configured: ['SmartChat is not available yet', 'The editor is not connected to this site yet. Please check back soon.'],
  unavailable: ['SmartChat did not load', 'Could not sign you in to the editor. Try again in a moment.'],
};

async function requestSignInUrl() {
  try {
    await waitForClerkLoaded();
    const token = await window.Clerk?.session?.getToken?.();
    if (!token) return { problem: 'signin' };
    const res = await fetch(SESSION_ENDPOINT, { method: 'POST', headers: { Authorization: `Bearer ${token}` } });
    const body = await res.json().catch(() => ({}));
    // The answer must point at the editor this site is configured with, nowhere else.
    if (res.ok && typeof body.url === 'string' && isSameStudioOrigin(new URL(body.url).origin)) return { url: body.url };
    if (res.status === 401) return { problem: 'signin' };
    if (res.status === 403) return { problem: 'not_allowed' };
    return { problem: body.error === 'not_configured' ? 'not_configured' : 'unavailable' };
  } catch {
    return { problem: 'unavailable' };
  }
}

// Dev port for OpenChatCut. The root SmartVideo dev server binds
// 3100; ai-vfx uses 3000; this uses 5199 to keep them distinct. In
// production, this is overridden by VITE_VIDEO_AGENT_STUDIO_URL.
const DEFAULT_DEV_URL = 'http://localhost:5199/';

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
  // Shown when no SmartChat address is configured (the editor is not hosted for this deployment yet).
  unavailableTitle: 'SmartChat is not available yet',
  unavailableBody: 'The editor is not connected to this site yet. Please check back soon.',
  // Local development only (never shown on a deployed site).
  splashErrorCommand: 'npm run dev:video-agent-studio',
  retryLabel: 'Retry',
  backLabel: 'Back to SmartVideo',
});

function configuredStudioUrl() {
  return (
    (typeof import.meta !== 'undefined' && import.meta.env?.VITE_VIDEO_AGENT_STUDIO_URL) ||
    (typeof window !== 'undefined' && window.__VIDEO_AGENT_STUDIO_URL__) ||
    ''
  );
}

const IS_DEV = typeof import.meta !== 'undefined' && !!import.meta.env?.DEV;

// A deployed site with no configured SmartChat address has nothing to frame yet.
function studioAvailable() {
  return !!configuredStudioUrl() || IS_DEV;
}

function resolveStudioUrl() {
  const url = (configuredStudioUrl() || DEFAULT_DEV_URL).toString();
  return url.endsWith('/') ? url : `${url}/`;
}

function isSameStudioOrigin(origin) {
  try {
    const studio = new URL(resolveStudioUrl());
    return origin === `${studio.protocol}//${studio.host}`;
  } catch (_) {
    return false;
  }
}

/**
 * Build the SmartVideo-branded chrome wrapper around the OpenChatCut
 * iframe.
 *
 * The chrome handles:
 *   - header (product name + tagline)
 *   - loading splash
 *   - error splash (with Retry button) if the iframe never loads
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

  // ---- Header (SmartVideo chrome) ----
  const header = document.createElement('div');
  header.className =
    'flex items-center justify-between px-4 md:px-6 py-3 border-b border-white/5 bg-black/60 backdrop-blur';
  header.innerHTML = `
    <div class="flex items-center gap-3 min-w-0">
      <div class="w-10 h-10 shrink-0 rounded-xl bg-primary/20 flex items-center justify-center text-primary">
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="M4 3h16a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2h-8l-5 4v-4H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z"/>
          <path d="M10 7.5v6l5-3z" fill="currentColor"/>
        </svg>
      </div>
      <div class="min-w-0">
        <h1 class="text-lg md:text-xl font-black text-white truncate">${VIDEO_AGENT_STUDIO_BRAND.productName}</h1>
        <p class="text-xs text-secondary truncate">${VIDEO_AGENT_STUDIO_BRAND.headerSubtitle}</p>
      </div>
    </div>
    <div class="flex items-center gap-2">
      <button id="va-back" type="button" class="btn-secondary-modern text-xs">
        ${VIDEO_AGENT_STUDIO_BRAND.backLabel}
      </button>
    </div>
  `;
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

  // ---- Error state (iframe never reaches a usable state) ----
  const errorSplash = document.createElement('div');
  errorSplash.id = 'va-error';
  errorSplash.className =
    'absolute inset-0 hidden flex-col items-center justify-center bg-app-bg text-center p-6';
  const unavailable = !studioAvailable();
  errorSplash.innerHTML = `
    <div class="max-w-lg w-full">
      <h2 class="text-xl font-black text-white mb-2">${unavailable ? VIDEO_AGENT_STUDIO_BRAND.unavailableTitle : VIDEO_AGENT_STUDIO_BRAND.splashErrorTitle}</h2>
      <p class="text-sm text-secondary mb-6">${unavailable ? VIDEO_AGENT_STUDIO_BRAND.unavailableBody : VIDEO_AGENT_STUDIO_BRAND.splashErrorBody}</p>
      ${IS_DEV ? `<code class="block text-xs bg-black/40 border border-white/10 rounded-md p-3 text-left text-white/70 mb-2">${VIDEO_AGENT_STUDIO_BRAND.splashErrorCommand}</code>
      <p class="text-xs text-white/40 mb-6 break-all">${escapeHtml(resolveStudioUrl())}</p>` : ''}
      <div class="flex items-center justify-center gap-3">
        ${unavailable ? '' : `<button id="va-retry" type="button" class="btn-primary-modern text-sm">${VIDEO_AGENT_STUDIO_BRAND.retryLabel}</button>`}
      </div>
    </div>
  `;
  stage.appendChild(errorSplash);
  if (unavailable) {
    // Nothing to load: show the notice at once instead of a spinner that times out.
    splash.remove();
    errorSplash.classList.remove('hidden');
    errorSplash.classList.add('flex');
  }

  const showProblem = (problem) => {
    const [title, body] = PROBLEMS[problem];
    errorSplash.querySelector('h2').textContent = title;
    errorSplash.querySelector('p').textContent = body;
    splash.classList.add('hidden');
    errorSplash.classList.remove('hidden');
    errorSplash.classList.add('flex');
  };

  // Local development has no gate: frame the editor directly. A deployed site signs in first.
  let closed = false;
  let signIns = [];
  const load = async () => {
    if (IS_DEV) { iframe.src = buildStudioUrl(initialProjectId); return; }
    const answer = await requestSignInUrl();
    if (closed) return;
    // The browser keeps the #/editor/<id> part across the gate's redirect.
    if (answer.url) iframe.src = answer.url + new URL(buildStudioUrl(initialProjectId)).hash;
    else showProblem(answer.problem);
  };
  if (!unavailable) load();

  // ---- Minimal readiness handshake ----
  // The shell treats the iframe as "ready" when any of:
  //   - the iframe's load event fires
  //   - a `studio.ready` postMessage arrives from the studio
  //   - a `health.pong` postMessage arrives in response to a
  //     `health.ping`
  // The shell never reads or relays any project, media, generation
  // or export data. This is purely a "the iframe is alive" signal.
  let revealed = false;
  const reveal = () => {
    if (revealed || !iframe.getAttribute('src')) return;
    revealed = true;
    if (splash.parentNode) splash.parentNode.removeChild(splash);
    iframe.style.opacity = '1';
  };

  const onMessage = (event) => {
    if (!isSameStudioOrigin(event.origin)) return;
    const data = event.data;
    if (!data || typeof data !== 'object') return;
    if (data.type === 'smartchat:reauth') {
      // The editor's session ran out: get a new way in.
      const now = Date.now();
      signIns = signIns.filter((at) => now - at < 60_000);
      if (signIns.length < REAUTH_LIMIT) { signIns.push(now); load(); }
    }
    if (data.type === 'studio.ready') reveal();
    if (data.type === 'health.pong') reveal();
    if (data.type === 'studio.error') {
      // Best-effort: log to console; the existing error splash will
      // surface if the iframe never reaches a usable state.
       
      console.warn('[SmartChat] studio reported error', data);
    }
  };
  window.addEventListener('message', onMessage);

  iframe.addEventListener('load', () => {
    // The OpenChatCut dev server can take a while to compile the
    // first time. Defer reveal a tick to allow postMessage readiness
    // messages to arrive first.
    setTimeout(reveal, 100);
  });

  // Optional: send a health.ping once. The studio can reply with
  // health.pong; we don't wait for the reply — the iframe load is
  // also a valid readiness signal.
  const healthPing = setTimeout(() => {
    try {
      iframe.contentWindow?.postMessage(
        { type: 'health.ping', source: 'smartvideo' },
        new URL(iframe.src).origin,
      );
    } catch (_) {
      /* ignore */
    }
  }, 1500);

  // If nothing has revealed the iframe after a generous window,
  // surface the error splash so the user is never stuck on the
  // spinner alone.
  const readyTimeout = window.setTimeout(() => {
    if (!revealed && !unavailable) {
      splash.classList.add('hidden');
      errorSplash.classList.remove('hidden');
      errorSplash.classList.add('flex');
    }
  }, 30_000);

  // ---- Back / Retry ----
  header.querySelector('#va-back')?.addEventListener('click', () => {
    window.history.length > 1 ? window.history.back() : goTo('apps');
  });
  errorSplash.querySelector('#va-retry')?.addEventListener('click', () => {
    revealed = false;
    stage.insertBefore(splash, iframe);
    splash.classList.remove('hidden');
    errorSplash.classList.add('hidden');
    errorSplash.classList.remove('flex');
    iframe.style.opacity = '0';
    load();
    window.clearTimeout(readyTimeout);
    window.clearTimeout(healthPing);
  });

  // ---- Cleanup hook for the router ----
  container.cleanup = () => {
    closed = true;
    window.clearTimeout(readyTimeout);
    window.clearTimeout(healthPing);
    window.removeEventListener('message', onMessage);
    window.removeEventListener('resize', fit);
    window.removeEventListener('sv:chrome-changed', fit);
    try {
      iframe.src = 'about:blank';
    } catch (_) {}
  };

  return container;
}

function buildStudioUrl(initialProjectId) {
  const base = resolveStudioUrl(); // always ends with "/"
  // The editor routes by URL hash (#/editor/<projectId>, see apps/video-agent-studio/src/app/appShell.ts); with no
  // project the plain address opens its project list. (This used to append "/" or "/project/<id>" to the address.)
  return initialProjectId ? `${base}#/editor/${encodeURIComponent(initialProjectId)}` : base;
}

function escapeHtml(s) {
  return String(s)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}
