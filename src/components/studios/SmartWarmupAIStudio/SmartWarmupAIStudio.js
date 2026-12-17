import { routeHash } from '../../../lib/routeUrl.js';
import { hasPaidAccess } from '../../../lib/clerkEntitlements.js';
import { createStudioVideoPagesButton } from '../../studio/studioVideoPagesButton.js';
import { createStudioPromoButton } from '../../studio/studioPromoButton.js';
import { createEditorBanner } from '../../../lib/thumbnails.js';

// SmartWarmupAI shows its screen without Clerk and reacts when Clerk arrives (whenClerkReady below), so the first page load
// shows it without waiting for Clerk (see appOpensBeforeClerk in lib/router.js, PR #460).
export const opensBeforeClerk = true;
// SmartWarmupAI studio: email warmup, cold outreach, unified inbox, CRM and automations.
//
// Hosts the vendored upstream dashboard (apps/warmbly-web, rebranded at build time and built to public/smartwarmupai-app by
// `npm run build:smartwarmupai`) and its Help site (apps/smartwarmupai-help, built to public/smartwarmupai-help) in same-origin iframes,
// with a Dashboard / Help switch. The dashboard runs on recorded demo data until a real backend is configured; see
// apps/warmbly-web/UPSTREAM.md and apps/smartwarmupai-brand/README.md.
//
// Everyone sees the dashboard at once, with no sign-in and no waiting: visitors and people who have not bought SmartVideo full
// access get the recorded demo data (?swai_demo=1, see apps/smartwarmupai-brand/live-config.js) and an Unlock button. Buyers start
// on the same demo screens while their live backend wakes in the background (it scales to zero when idle), then move to their
// own data once it answers. The backend itself still requires a paid sign-in for every real action, and when it refuses one
// (403 not_entitled, passed on by the dashboard) the studio goes back to the sample screens with the Unlock button.
const APP = '/smartwarmupai-app';
const HELP = '/smartwarmupai-help';

// Studio deep links (#/smartwarmupai/<view>) → dashboard routes. #/smartwarmupai/help[/<docs path>] opens the Help site.
const VIEW_ROUTES = {
  dashboard: '/app/analytics', campaigns: '/app/campaigns', inbox: '/app/unibox', contacts: '/app/contacts',
  pipeline: '/app/crm/deals', mailboxes: '/app/emails', deliverability: '/app/deliverability',
  automations: '/app/automations', integrations: '/app/integrations', settings: '/app/settings/profile',
};

async function isBuilt(base) {
  try {
    const res = await fetch(`${base}/index.html`, { cache: 'no-store' });
    if (!res.ok) return false;
    // A dev server answers unknown paths with the host's own page, so confirm it is the built site.
    return (await res.text()).includes(`${base}/`);
  } catch {
    return false;
  }
}

// The dashboard opens in its light theme. SmartVideo is dark, so default it to the dashboard's own dark theme.
// 'theme-default' is the dashboard's brand-default setting (apps/warmbly-web/src/lib/theme.ts), read before first paint;
// a theme the viewer picked themselves ('theme') always wins, so this never overrides their choice.
function defaultToDarkTheme() {
  try {
    // Only when nothing is set: never replace a default the dashboard or a brand already stored.
    if (!localStorage.getItem('theme') && !localStorage.getItem('theme-default')) localStorage.setItem('theme-default', 'dark');
  } catch {
    // No storage: the dashboard keeps its own default.
  }
}

// The frame's colour until the dashboard paints: dark unless the viewer explicitly chose light.
function frameBackground() {
  try {
    return localStorage.getItem('theme') === 'light' ? '#fff' : '#111214';
  } catch {
    return '#111214';
  }
}

// SmartWarmupAI has no sign-in of its own. apps/smartwarmupai-brand/live-config.js serves the live backend only to a visitor with a
// SmartVideo (Clerk) session, read from this same cookie; anyone else gets the dashboard on recorded demo data. The studio narrows
// that further to buyers with ?swai_demo (see below).
export function hasHostSession(cookie = document.cookie) {
  return /(?:^|;\s*)__client_uat(?:_[^=;]*)?=(?!0(?:;|$))[^;]+/.test(cookie);
}

// With the live backend (apps/smartwarmupai-brand/live-config.js turns demo off) the service scales to zero when idle and takes up to
// a minute to wake. Wake it in the background before moving a buyer to their live data, instead of letting their first sign-in time
// out. A demo build has no backend and skips this. Resolves true once the backend answers, false on a demo build, without a
// SmartVideo session (live-config.js serves demo data then, so there is no backend to wait for) or after `maxMs`.
// `onDemoBuild` runs only when the config plainly says demo (or is missing), not when the probe failed, so a caller can tell
// "there is no live data here" apart from "could not reach it".
export async function waitForBackend({ onWaiting, onDemoBuild, maxMs = 120000, stepMs = 3000, fetchImpl = fetch, signedIn = hasHostSession(), sleep = (ms) => new Promise((r) => setTimeout(r, ms)) } = {}) {
  if (!signedIn) return false; // demo data: there is no backend to wait for
  const until = Date.now() + maxMs;
  // Everything here is bounded by the same budget: a request that stalls (headers, body or the whole connection) must
  // never keep the dashboard from loading. `withinMs` gives up on the work itself, so it holds even for a fetch that
  // ignores its abort signal.
  const withinMs = (ms, run) => new Promise((resolve) => {
    const ctrl = new AbortController();
    const timer = setTimeout(() => { ctrl.abort(); resolve(undefined); }, Math.max(1, ms));
    Promise.resolve().then(() => run(ctrl.signal)).then(
      (v) => { clearTimeout(timer); resolve(v); },
      () => { clearTimeout(timer); resolve(undefined); },
    );
  });

  const live = await withinMs(Math.min(maxMs, 10000), async (signal) => {
    const res = await fetchImpl(`${APP}/config.js`, { cache: 'no-store', signal });
    if (res.status === 404) return false; // no config: a demo build
    if (!res.ok) throw new Error(`config ${res.status}`); // a server error says nothing about the build: unknown, retryable
    // The shipped config holds both a demo and a live branch; a live one is any that can turn on the host session.
    return /HOST_SESSION:\s*["']1["']/.test(await res.text());
  });
  if (live === false) { onDemoBuild?.(); return false; } // demo build or no config
  if (!live) return false; // the probe failed or ran out of time: unknown, not demo
  onWaiting?.();
  while (Date.now() < until) {
    const ok = await withinMs(Math.min(until - Date.now(), 30000), async (signal) => (await fetchImpl('/smartwarmupai-api/health', { cache: 'no-store', signal })).ok);
    if (ok) return true;
    if (Date.now() >= until) return false;
    await sleep(globalThis.document?.hidden ? stepMs * 5 : stepMs); // a hidden tab checks less often
  }
  return false;
}

// Clerk loads after the page; wait for it in the background (never in front of the dashboard) to learn whether this person bought.
export async function whenClerkReady({ maxMs = 15000, stepMs = 250, sleep = (ms) => new Promise((r) => setTimeout(r, ms)), getClerk = () => globalThis.window?.Clerk } = {}) {
  const until = Date.now() + maxMs;
  for (;;) {
    const clerk = getClerk();
    if (clerk?.loaded || clerk?.user) return clerk;
    if (Date.now() >= until) return null;
    await sleep(stepMs);
  }
}

/**
 * The dashboard view to reopen on live data: the top-level view the person is on in the sample screens (a sample
 * record's own page has no live twin, so it goes back to its list), or `fallback` when the frame can't be read.
 */
export function liveViewSrc(pathname, fallback) {
  const path = String(pathname || '');
  if (!path.startsWith(`${APP}/app/`)) return fallback;
  const inside = path.slice(APP.length);
  const view = Object.values(VIEW_ROUTES)
    .filter((route) => inside === route || inside.startsWith(`${route}/`))
    .sort((a, b) => b.length - a.length)[0];
  return view ? `${APP}${view}` : fallback;
}

/**
 * True for the dashboard's word that the backend refused this person SmartVideo paid access (403 not_entitled; see
 * apps/warmbly-web/src/lib/hostSessionAccess.ts). Only the dashboard frame itself, on this origin, can say it.
 */
export function isNotEntitledMessage(event, appWindow, origin = globalThis.location?.origin) {
  return !!event && !!appWindow && event.source === appWindow && event.origin === origin
    && event.data?.source === 'smartwarmupai' && event.data?.type === 'not_entitled';
}

// ?swai_demo=1 opens the recorded demo data with no sign-in; ?swai_demo=0 the live data (apps/smartwarmupai-brand/live-config.js).
const withDemoFlag = (src, on) => `${src}${src.includes('?') ? '&' : '?'}swai_demo=${on ? 1 : 0}`;

export function SmartWarmupAIStudio() {
  defaultToDarkTheme();
  const container = document.createElement('div');
  Object.assign(container.style, { width: '100%', display: 'flex', flexDirection: 'column', overflow: 'hidden' });
  // Pin to the viewport below the header (the app shell grows with the sidebar).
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
  window.addEventListener('sv:chrome-changed', fit); // full-screen studio mode hides or restores the top bar

  const bar = document.createElement('div');
  bar.dataset.swaiBar = ''; // full-screen mode nudges this bar right so the Menu tab in the corner covers nothing (global.css)
  Object.assign(bar.style, { display: 'flex', gap: '4px', padding: '6px 10px', borderBottom: '1px solid rgba(128,128,128,.25)', background: 'rgba(128,128,128,.06)' });
  const mkTab = (label, key) => {
    const b = document.createElement('button'); b.type = 'button'; b.textContent = label; b.dataset.tab = key;
    Object.assign(b.style, { padding: '4px 12px', borderRadius: '8px', border: '0', background: 'transparent', color: 'inherit', cursor: 'pointer', font: 'inherit', fontSize: '13px', opacity: '.7' });
    return b;
  };
  const tabApp = mkTab('Dashboard', 'app'); const tabHelp = mkTab('Help', 'help'); bar.append(tabApp, tabHelp);
  // Public feature pages for SmartWarmupAI (built by scripts/build-warmup-pages.mjs), one click from the studio.
  // What the dashboard is showing (sample or live data) and, for people who have not bought, the way in. Inline, never a cover.
  const status = document.createElement('div'); status.dataset.swaiStatus = '';
  Object.assign(status.style, { marginLeft: 'auto', display: 'none', alignItems: 'center', gap: '8px', fontSize: '12px', opacity: '.85' });
  bar.append(status);
  const features = document.createElement('a'); features.href = '/email-warmup/'; features.textContent = 'Features';
  Object.assign(features.style, { marginLeft: 'auto', padding: '4px 12px', borderRadius: '8px', color: 'inherit', textDecoration: 'none', fontSize: '13px', opacity: '.7' });
  bar.append(features, createStudioPromoButton({ studioId: 'smartwarmupai' }) || '', createStudioVideoPagesButton({ studioId: 'smartwarmupai' }));
  const host = document.createElement('div');
  Object.assign(host.style, { position: 'relative', flex: '1 1 0%', minHeight: '0', height: '100%' });
  container.append(createEditorBanner('smartwarmupai', 'SmartWarmupAI', 'Email warmup, cold outreach, unified inbox and CRM'), bar, host);

  const frames = {};
  let disposed = false;
  let current = 'app'; // the tab the person is on; kept when the dashboard moves to live data
  const makeFrame = (key, src, title) => {
    const f = document.createElement('iframe'); f.src = src; f.title = title; f.dataset.frame = key;
    f.setAttribute('allow', 'clipboard-read; clipboard-write; fullscreen');
    Object.assign(f.style, { position: 'absolute', inset: '0', width: '100%', height: '100%', border: '0', background: frameBackground(), display: 'none' });
    host.appendChild(f); frames[key] = f; return f;
  };
  const show = (key, src) => {
    current = key;
    if (src && frames[key]) frames[key].src = src;
    for (const [k, f] of Object.entries(frames)) f.style.display = k === key ? 'block' : 'none';
    for (const b of [tabApp, tabHelp]) { const on = b.dataset.tab === key; b.style.opacity = on ? '1' : '.7'; b.style.fontWeight = on ? '600' : '400'; b.style.background = on ? 'rgba(128,128,128,.18)' : 'transparent'; b.setAttribute('aria-pressed', String(on)); }
  };
  tabApp.onclick = () => show('app');
  tabHelp.onclick = () => show('help');

  const setStatus = (text, button) => {
    status.replaceChildren();
    features.style.marginLeft = text ? '0' : 'auto';
    if (!text) { status.style.display = 'none'; return; }
    status.style.display = 'flex';
    const t = document.createElement('span'); t.textContent = text; status.append(t);
    if (button) status.append(button);
  };
  const actionButton = (label, onClick) => {
    const b = document.createElement('button'); b.type = 'button'; b.textContent = label;
    Object.assign(b.style, { padding: '3px 10px', borderRadius: '8px', border: '0', background: '#d9ff00', color: '#000', cursor: 'pointer', font: 'inherit', fontSize: '12px', fontWeight: '700' });
    b.onclick = onClick; return b;
  };

  const hash = routeHash().match(/#\/smartwarmupai\/([\w/-]+)/)?.[1] || '';
  const wantsHelp = hash === 'help' || hash.startsWith('help/');
  const appSrc = `${APP}${VIEW_ROUTES[hash] || '/app/emails'}`;
  let helpBuilt = false;
  const loadApp = (src) => {
    const old = frames.app;
    const appFrame = makeFrame('app', src, 'SmartWarmupAI');
    if (helpBuilt) {
      // A help link clicked inside the dashboard opens the Help tab instead of a new browser tab.
      appFrame.addEventListener('load', () => {
        try {
          appFrame.contentDocument.addEventListener('click', (e) => {
            const a = e.target.closest && e.target.closest(`a[href^="${HELP}/"]`);
            if (!a || e.defaultPrevented || e.metaKey || e.ctrlKey || e.shiftKey) return;
            e.preventDefault(); e.stopPropagation();
            show('help', a.getAttribute('href'));
          }, true);
        } catch { /* cross-origin dashboard: links open normally */ }
      });
    }
    if (old) old.remove();
    show(current);
  };

  // A buyer: wake their backend quietly, then swap the sample screens for their live data.
  let goingLive = false;
  let noLiveData = false;
  // The backend refused this person (403 not_entitled) even though Clerk in the browser said they bought: the server
  // decides, so stay on the sample screens with the upgrade offer until they go through it again.
  let serverRefused = false;
  let stopListening = null;
  let clerkRef = null;
  const access = () => {
    const c = globalThis.window?.Clerk || clerkRef;
    return { paid: hasPaidAccess(c || undefined), signedIn: !!c?.user };
  };
  const currentView = () => {
    try { return frames.app?.contentWindow?.location?.pathname || ''; } catch { return ''; }
  };
  const goLive = async () => {
    if (goingLive || disposed) return;
    goingLive = true;
    // Whatever happens below (a throw included), the studio must never be left believing it is still going live.
    try {
      setStatus('Sample data while your live data connects…');
      let demoBuild = false;
      const up = await waitForBackend({ onDemoBuild: () => { demoBuild = true; } });
      if (disposed) return;
      // They may have signed out while the backend woke: what the studio shows follows their access as it is now.
      const now = access();
      if (!now.paid || serverRefused) { offerUnlock(now.signedIn); return; }
      // Only a backend that answered gets the live address; anything else keeps the sample screens showing.
      if (up) {
        setStatus('');
        // Keep the view they moved to while the backend woke (same-origin frame, so its address is readable).
        loadApp(withDemoFlag(liveViewSrc(currentView(), appSrc), false));
        return;
      }
      // A demo-only build has no live data to move to: the sample screens are all there is, so stop here for good.
      if (demoBuild) { noLiveData = true; setStatus(''); return; }
      setStatus('Your live data is still starting.', actionButton('Try again', () => goLive()));
    } catch (err) {
      // The error alone (its message), never the request or token that led to it.
      console.warn('SmartWarmupAI: going live failed:', err?.message || String(err));
      if (!disposed) setStatus('Your live data could not connect.', actionButton('Try again', () => goLive()));
    } finally {
      goingLive = false;
    }
  };
  const offerUnlock = (signedIn) => {
    setStatus('You are looking at sample data.', actionButton(signedIn ? 'Unlock' : 'Sign in', async () => {
      const { default: UpgradePrompt } = await import('../../UpgradePrompt.js');
      if (await UpgradePrompt({ feature: 'SmartWarmupAI' })) { serverRefused = false; goLive(); }
    }));
  };

  // The backend has the last word on paid access: when it refuses (the dashboard says so), go back to the sample screens,
  // on the same view, with the upgrade offer.
  const onMessage = (event) => {
    if (disposed || !isNotEntitledMessage(event, frames.app?.contentWindow)) return;
    serverRefused = true;
    if (frames.app?.src.includes('swai_demo=0')) loadApp(withDemoFlag(liveViewSrc(currentView(), appSrc), true));
    offerUnlock(access().signedIn);
  };
  window.addEventListener('message', onMessage);

  (async () => {
    const [appBuilt, helpOk] = await Promise.all([isBuilt(APP), isBuilt(HELP)]);
    if (disposed) return;
    if (!appBuilt) {
      host.textContent = 'The SmartWarmupAI dashboard has not been built yet. Run `npm run build:smartwarmupai`.';
      Object.assign(host.style, { padding: '24px' });
      return;
    }
    helpBuilt = helpOk;
    if (helpBuilt) {
      // Help pages are folders (getting-started/index.html): keep the trailing slash so their relative links resolve.
      const helpPage = wantsHelp ? hash.slice(5).replace(/^\//, '').replace(/([^/])$/, '$1/') : '';
      makeFrame('help', `${HELP}/${helpPage}`, 'SmartWarmupAI Help');
    } else tabHelp.style.display = 'none';
    current = wantsHelp && helpBuilt ? 'help' : 'app';
    // The screens, at once, for everyone.
    loadApp(withDemoFlag(appSrc, true));
    const clerk = await whenClerkReady();
    if (disposed) return;
    const decide = (c) => {
      if (disposed) return;
      const isLive = !!frames.app?.src.includes('swai_demo=0');
      if (hasPaidAccess(c || undefined) && !serverRefused) {
        if (!goingLive && !isLive && !noLiveData) goLive();
        return;
      }
      if (goingLive) return; // goLive checks access again before it shows live data
      // Signed out or no longer entitled: back to the sample screens, on the same view.
      if (isLive) loadApp(withDemoFlag(liveViewSrc(currentView(), appSrc), true));
      offerUnlock(!!c?.user);
    };
    decide(clerk);
    // Signing in (from the Sign in button or anywhere else) or buying later changes the answer without a reload.
    const subscribe = (c) => {
      try { stopListening = c?.addListener?.(() => decide(globalThis.window?.Clerk || c)) || null; } catch { /* Clerk not ready */ }
    };
    const present = clerk || globalThis.window?.Clerk;
    if (present) { clerkRef = present; subscribe(present); return; }
    // Clerk can load later than the first wait on a slow connection: keep looking, quietly, until it appears,
    // the studio closes, or 10 minutes pass.
    const until = Date.now() + 10 * 60 * 1000;
    while (!disposed && Date.now() < until) {
      await new Promise((r) => setTimeout(r, 2000));
      const late = globalThis.window?.Clerk;
      if (!late) continue;
      if (disposed) return;
      clerkRef = late;
      subscribe(late);
      if (late.loaded || late.user) decide(late);
      return;
    }
  })();

  container.cleanup = () => {
    disposed = true;
    try { stopListening?.(); } catch { /* ignore */ }
    window.removeEventListener('resize', fit);
    window.removeEventListener('sv:chrome-changed', fit);
    window.removeEventListener('message', onMessage);
  };
  return container;
}

export default SmartWarmupAIStudio;
