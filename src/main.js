import './style.css';
import './components/modals/modal-styles.css';
import './styles/outline-buttons.css';
import './styles/studio-tooltip.css';

// Popcorn.JS — initialize as early as possible (ESM init replicating
// lib/PopcornProxy.js). initPopcorn() runs labeled dynamic imports so the
// real error surfaces in the dev-tools console if any step fails.
import { initPopcorn } from './lib/popcornInit.js';
import { parseLocation, installLinkInterceptor } from './lib/routeUrl.js';
const IS_WATCH_PAGE = /^(watch|v|p)\//.test(parseLocation().page);
// The public video player (/watch/<id>, /v/<business>/<slug>) and landing pages (/p/<slug>) don't use Popcorn.
(IS_WATCH_PAGE ? Promise.resolve(null) : initPopcorn()).then(() => {
  if (IS_WATCH_PAGE) return;
  console.log('[popcorn]', typeof window.Popcorn, Object.keys(window.Popcorn.registryByName || {}).length);
}).catch((e) => {
  console.error('[popcorn] init failed', e);
});

import { Header } from './components/Header.js';
import { Sidebar } from './components/Sidebar.js';
import { mountStudioFocusToggle } from './components/studio/StudioFocusToggle.js';
import { mountStudioFocusBell } from './components/studio/StudioFocusBell.js';
import { initRouter, navigate, getCurrentPage, isCurrentRoute, isKnownPage, isAppPage, appOpensBeforeClerk, preloadAppPages } from './lib/router.js';
import { mountAskSmartVideo } from './features/ask-smartvideo/AskSmartVideo.js';
import { mountGenerationNotifications } from './components/studio/generationNotifications.js';
import { mountCaptionLibrarySave } from './lib/captionLibrarySave.js';
import { mountStudioTooltips } from './components/studio/tooltipLayer.js';
import { mountLandingPageButtons } from './components/studio/landingPageAttach.js';
import { mountStaleVersionGuard } from './lib/staleVersion.js';
import { ensureClerkLoaded, onClerkSignedIn } from './lib/clerkInit.js';
import { watchSmartcutSignOut } from './lib/smartcutSession.js';
import { claimSavedItemsIfSignedIn } from './lib/savedClaim.js';
import { perfMonitor } from './lib/performance.js';
import { analytics } from './lib/analytics.js';
import { showToast } from './lib/loading.js';
import { escapeHtml } from './lib/security.js';
import { isDevBypass, apiKeyManager } from './lib/apiKeyManager.js';
import { initAccountKeySync, syncKeysWithAccount, whenAccountKeysSynced } from './lib/apiKeySync.js';
import { setupGlobalErrorHandlers } from './lib/errorBoundary.js';
import { skipsSetupPopup } from './lib/setupPopupRoutes.js';
import { ErrorBoundary } from './components/ErrorBoundary.jsx';

setupGlobalErrorHandlers();

console.log('[App] Starting initialization...');

// Track initialization performance
const initStart = performance.now();

// A tab from before a deploy: "SmartVid was updated. Reload" instead of dead buttons. Mounted here, before any page
// branch (public pages, sign-in/account pages, the app), so every page gets it.
mountStaleVersionGuard();

// Global error handlers for uncaught exceptions
window.addEventListener('error', (event) => {
  console.error('[Global Error]', event.error);

  // Suppress common non-fatal and storage/worker/network noise globally
  const message = event.message || '';
  if (
    message.includes('ResizeObserver') ||
    message.includes('passive event listener') ||
    message.includes('non-passive') ||
    message.includes('QuotaExceededError') ||
    message.includes('NS_ERROR_DOM_QUOTA_REACHED') ||
    message.includes('SecurityError') ||
    message.includes('DOM Exception 18') ||
    message.includes('Failed to construct \'Worker\'') ||
    message.includes('Script at') ||
    message.includes('Load failed') ||
    message.includes('Script error.')
  ) {
    return;
  }

  analytics.trackError('uncaught_exception', message || 'Unknown error', {
    filename: event.filename,
    lineno: event.lineno
  });

  // Do not show a toast here. Fatal UI-breaking init errors are handled
  // by the fallback page below; everything else is logged/analytics only.
});

window.addEventListener('unhandledrejection', (event) => {
  console.error('[Unhandled Promise Rejection]', event.reason);

  if (
    event.reason?.name === 'AbortError' ||
    event.reason?.message?.includes('cancelled') ||
    event.reason?.message?.includes('Request cancelled')
  ) {
    return;
  }

  analytics.trackError('unhandled_rejection', event.reason?.message || String(event.reason));
});

// Service worker registration for offline support (production)
if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').then((reg) => {
      // A new version of the worker takes over by itself (it skips waiting); tell the person to refresh to get the matching page code.
      reg.addEventListener('updatefound', () => {
        const next = reg.installing;
        next?.addEventListener('statechange', () => {
          if (next.state === 'installed' && navigator.serviceWorker.controller) showToast('A new version is available. Refresh the page to update.', 'info', 10000);
        });
      });
    }).catch(err => {
      console.log('[SW] Registration failed:', err);
    });
  });
}

// Notification clicks from the service worker (Web Push): open the owner's alerts like the header bell does.
import { installPushMessageListener, consumeAlertsMarker } from './lib/push/openAlerts.js';
installPushMessageListener();
consumeAlertsMarker();

// Visibility change handler - pause/resume operations when tab is hidden
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    // Page is hidden - pause non-essential operations
    console.log('[App] Page hidden, pausing operations');
  } else {
    // Page is visible again
    console.log('[App] Page visible, resuming operations');
  }
});

// Online/offline detection
window.addEventListener('online', () => {
  showToast('Connection restored', 'success', 3000);
});

window.addEventListener('offline', () => {
  showToast('You are offline. Some features may not work.', 'warning', 10000);
});

(async () => {
try {
  const app = document.querySelector('#app');
  if (!app) {
    throw new Error('App container not found');
  }

  app.innerHTML = '';

  // Signing out ends the SmartChat editor's own session too, on whichever page it happens (does nothing for someone who never opened it).
  watchSmartcutSignOut();

  // Compute initial page from URL (deep linking + studio query param)
  // Both URL forms work: clean paths (/signin) and the older hash routes (/#/signin,
  // /?a=1#/image, /#/edit?asset=7). See lib/routeUrl.js.
  const parsedLocation = parseLocation();
  let initialPage = parsedLocation.page;

  // A business's own domain (netlify/edge-functions/custom-domain.js): videos.acme.com/intro opens /v/acme/intro.
  const customRoute = document.querySelector('meta[name="sv-route"]')?.getAttribute('content');
  if (customRoute && /^v\/[a-z0-9-]+\/[a-z0-9-]+$/.test(customRoute)) initialPage = customRoute;

  // Handle studio query param
  const studioParam = new URLSearchParams(window.location.search).get('studio');
  if (studioParam) {
    initialPage = studioParam;
  }

  // Full-page landing route — no header/sidebar shell
  if (initialPage === 'landing') {
    const { default: LandingPage } = await import('./components/landing/LandingPage.jsx');
    const landingPage = await LandingPage();
    app.appendChild(landingPage);
    console.log('[App] Landing page rendered');
    return;
  }

  // No-spend preview of one Edit Studio app (/edit-preview?tool=app-<id>), shown in an iframe on the
  // Edit Studio guide page: the real tool UI with no app shell, no sign-in and nothing generated.
  if (initialPage.split(/[?#]/)[0].replace(/\/+$/, '') === 'edit-preview') {
    const { EditStudio } = await import('./components/EditStudio.js');
    const holder = document.createElement('div');
    holder.style.cssText = 'height:100vh;overflow:hidden';
    holder.appendChild(EditStudio({ embed: true }));
    app.appendChild(holder);
    // Esc inside the preview frame never reaches the guide page, so ask the page to close the dialog.
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && window.parent !== window) window.parent.postMessage({ source: 'sv-edit-preview', type: 'close' }, window.location.origin);
    });
    return;
  }

  // Public studio feature guides (/studios, /studios/<slug>): no app shell,
  // no sign-in. Prerendered to static HTML at build time for SEO.
  const legalPath = initialPage.split(/[?#]/)[0].replace(/\/+$/, '');
  if (legalPath === 'privacy' || legalPath === 'terms') {
    const { mountLegalPage } = await import('./components/guides/mountLegalPage.js');
    mountLegalPage(app, legalPath);
    return;
  }
  if (legalPath === 'smartsocial') {
    const { mountSmartSocialPage } = await import('./components/guides/mountSmartSocialPage.js');
    mountSmartSocialPage(app);
    return;
  }
  if (legalPath === 'outcomes') {
    const { mountOutcomesPage } = await import('./components/guides/mountOutcomesPage.js');
    mountOutcomesPage(app);
    return;
  }
  const guidePath = initialPage.split(/[?#]/)[0].replace(/\/+$/, '');
  if (guidePath === 'demos' || /^demos\/[a-z0-9-]+$/.test(guidePath)) {
    const { mountDemoPage } = await import('./components/guides/mountDemoPage.js');
    mountDemoPage(app, guidePath.slice('demos/'.length));
    return;
  }
  if (guidePath === 'studios' || /^studios\/[a-z0-9-]+$/.test(guidePath)) {
    const { mountGuidePage } = await import('./components/guides/mountGuidePage.js');
    mountGuidePage(app, guidePath.slice('studios/'.length));
    console.log('[App] Studio guide rendered');
    return;
  }

  // Public interactive video player (/watch/<id>): no app shell, no sign-in.
  if (initialPage.startsWith('watch/')) {
    const { mountWatchPage } = await import('./pages/WatchPage.jsx');
    await mountWatchPage(app, decodeURIComponent(initialPage.slice('watch/'.length).split(/[/?#]/)[0]));
    console.log('[App] Watch page rendered');
    return;
  }

  // Public video landing page (/p/<slug>): no app shell, no sign-in.
  if (initialPage.startsWith('p/')) {
    const { mountVideoPage } = await import('./pages/VideoPage.jsx');
    await mountVideoPage(app, decodeURIComponent(initialPage.slice('p/'.length).split(/[/?#]/)[0]));
    console.log('[App] Video landing page rendered');
    return;
  }

  // Readable public link: /v/<business>/<video-slug> (same player).
  if (initialPage.startsWith('v/')) {
    const [business, slug] = initialPage.slice(2).split(/[?#]/)[0].split('/').map((p) => decodeURIComponent(p || ''));
    const { mountWatchPage } = await import('./pages/WatchPage.jsx');
    await mountWatchPage(app, { business, slug });
    console.log('[App] Watch page rendered (readable link)');
    return;
  }

  // Auth + account pages are owned by Clerk (Option A: replaces Supabase
  // sign-in). Custom app-styled pages handle sign-in, sign-up, forgot-password
  // and reset-password (built on Clerk's reset_password_email_code flow).
  // /account and /profile render Clerk-protected pages.
  const CLERK_PAGES = ['signin', 'signup', 'forgot-password', 'reset-password', 'account', 'profile'];
  if (CLERK_PAGES.includes(initialPage)) {
    if (!import.meta.env.VITE_CLERK_PUBLISHABLE_KEY) {
      app.innerHTML = '<div style="display:flex;align-items:center;justify-content:center;height:100vh;background:#020205;color:#fff;flex-direction:column;padding:20px;text-align:center;"><h1 style="color:#ff4444;margin-bottom:16px;">Clerk not configured</h1><p style="color:#aaa;">Set VITE_CLERK_PUBLISHABLE_KEY to enable authentication.</p></div>';
      return;
    }
    let mountClerkRoute = null;
    try {
      const mod = await import('./components/auth/ClerkAuth.jsx');
      mountClerkRoute = mod.mountClerkRoute;
    } catch (e) {
      console.error('[App] ClerkAuth.jsx failed to load:', e);
      app.innerHTML = '<div style="display:flex;align-items:center;justify-content:center;height:100vh;background:#020205;color:#fff;flex-direction:column;padding:20px;text-align:center;"><h1 style="color:#ff4444;margin-bottom:16px;">Authentication Error</h1><p style="color:#aaa;">Failed to load authentication. Please refresh the page.</p></div>';
      return;
    }
    const rootEl = document.createElement('div');
    app.appendChild(rootEl);
    mountClerkRoute(initialPage, rootEl);
    console.log('[App] Clerk page rendered: ' + initialPage);
    return;
  }

  // App-wide onboarding (#/onboarding): full page, no header or side menu. New sign-ups land here, and so does anyone
  // signed in who has not FINISHED it, on whatever page they open first (once per browser session; leaving it for
  // the Academy only hides it until their next session). `#/onboarding?redo=1` (Settings > Redo onboarding) restarts it.
  const onboardingParams = new URLSearchParams(`${initialPage.split('?')[1] || ''}&${window.location.search.slice(1)}`);
  let onboardingPage = initialPage.split('?')[0];
  const onbForced = onboardingParams.get('onbgate') === '1'; // test hook: turns the gate on inside the ?dev bypass
  try {
    const { shouldOpenOnboarding, rememberReturnRoute, SHOWN_KEY } = await import('./lib/onboarding/gate.js');
    if (shouldOpenOnboarding({
      page: onboardingPage, isDev: isDevBypass, hasClerk: !!import.meta.env.VITE_CLERK_PUBLISHABLE_KEY,
      shownThisSession: !!sessionStorage.getItem(SHOWN_KEY), inIframe: window.top !== window.self, forced: onbForced,
    })) {
      if (!isDevBypass) await ensureClerkLoaded();
      const { needsOnboarding } = await import('./lib/onboarding/store.js');
      if (await needsOnboarding(window.Clerk?.user?.id || '', { guest: isDevBypass && onbForced })) {
        rememberReturnRoute(onboardingPage);
        onboardingPage = 'onboarding';
      }
    }
  } catch (err) {
    console.warn('[App] Onboarding check failed, continuing to the app:', err.message);
  }
  if (onboardingPage === 'onboarding') {
    if (!isDevBypass) {
      try { await ensureClerkLoaded(); } catch (err) { console.warn('[App] Clerk preload failed:', err.message); }
    }
    const { mountOnboardingPage } = await import('./components/onboarding/OnboardingPage.js');
    await mountOnboardingPage(app, { redo: onboardingParams.get('redo') === '1' });
    console.log('[App] Onboarding rendered');
    return;
  }

  const { header: headerEl, headerAuthSlot } = Header((page) => navigate(page));
  app.appendChild(headerEl);
  mountGenerationNotifications((page) => navigate(page));
  mountCaptionLibrarySave();
  mountStudioTooltips();
  mountLandingPageButtons(); // "Create landing page" beside every studio's Download link, in that studio's own style
  mountAskSmartVideo({ navigate: (page) => navigate(page), getPage: () => getCurrentPage() || '' });

  const body = document.createElement('div');
  // min-h-0 keeps the row inside the viewport: without it the (long) sidebar
  // stretches every studio to the sidebar's height and centred layouts drift
  // off-screen. Each column scrolls on its own.
  body.className = 'flex flex-1 min-h-0 overflow-hidden';

  const { sidebar, toggleBtn } = Sidebar((page) => navigate(page));
  body.appendChild(sidebar);
  document.body.appendChild(toggleBtn);
  mountStudioFocusToggle();
  mountStudioFocusBell(headerEl); // the top bar's bell is hidden in full screen, so studios (the Timeline editor too) get a mirror beside the Menu tab

  const contentArea = document.createElement('main');
  contentArea.id = 'content-area';
  contentArea.className = 'flex-1 min-w-0 min-h-0 relative w-full flex flex-col bg-app-bg overflow-y-auto';
  body.appendChild(contentArea);

  app.appendChild(body);

  let mountHeaderAuth = null;
  try {
    const mod = await import('./components/auth/HeaderAuth.jsx');
    mountHeaderAuth = mod.mountHeaderAuth;
  } catch (e) {
    console.warn('[App] HeaderAuth.jsx failed to load, continuing without header auth:', e);
  }
  if (mountHeaderAuth) {
    mountHeaderAuth(headerAuthSlot);
  }

  initRouter(contentArea, (page) => {
    headerEl.dispatchEvent(new CustomEvent('route-changed', { detail: { page } }));
    sidebar.dispatchEvent(new CustomEvent('route-changed', { detail: { page } }));
    window.dispatchEvent(new CustomEvent('sv:route-changed', { detail: { page } }));
    if (typeof activeTimelineModal?.unmount === 'function') {
      activeTimelineModal.unmount();
    }
    if (window._thumbModal && typeof window._thumbModal.close === 'function') {
      window._thumbModal.close();
      window._thumbModal = null;
    }
    // Window-level "a page is on screen" signal (route-changed above is scoped to the header and sidebar).
    // The guided tours (src/lib/tours) start from it.
    window.dispatchEvent(new CustomEvent('app:route-ready', { detail: { page } }));
  });
  // A sample prompt chosen in the onboarding lands in the studio's empty prompt box.
  import('./lib/onboarding/samplePrompt.js').then((m) => m.installSampleHandoff()).catch(() => {});
  // A website given in the onboarding becomes a first brand (free, silent, best effort).
  import('./lib/onboarding/brandPrefill.js').then((m) => m.runStagedBrandPrefill()).then(async (kit) => {
    if (!kit) return;
    const { showToast } = await import('./lib/loading.js');
    const logo = kit.logoUrl ? ' logo,' : '';
    showToast(`We found ${kit.brandName || 'your brand'}:${logo} colors and photos are saved in Find My Brand, ready for an ad.`, 'success', 7000);
  }).catch(() => {});

  // Guided tours: the app tour once, then each studio's tour the first time it is opened. Set up before the first
  // navigation so the first page is covered; a failure here must never stop the app.
  try {
    const { initTours } = await import('./lib/tours/autoStart.js');
    window.__tours = initTours({ getPage: () => getCurrentPage() || '' });
  } catch (err) {
    console.warn('[App] Guided tours unavailable:', err.message);
  }

  // Browser Back/Forward and hand-edited URLs: the browser has already moved the address bar,
  // so just open the page it now points at. Back between two hash URLs fires popstate and
  // hashchange both; isCurrentRoute drops the second one.
  const syncFromLocation = () => {
    const { page, params } = parseLocation();
    if (page === 'landing' || isCurrentRoute(page)) return;
    navigate(page, params, { history: 'none' });
  };
  // Links to app pages (/image, #/image, /?a=1#/image) open in-app instead of reloading.
  installLinkInterceptor({ navigate: (page, params) => navigate(page, params), isKnownPage });
  window.addEventListener('popstate', syncFromLocation);
  window.addEventListener('hashchange', syncFromLocation);

  // Track initialization time
  const initDuration = performance.now() - initStart;
  perfMonitor.trackPageLoad('initialization', initDuration);
  
  console.log(`[App] Initialized in ${initDuration.toFixed(2)}ms`);
  
  console.log('[App] Navigating to initial page:', initialPage);
  // Preserve any deep-link query params (e.g. ?asset=<id> for Render) so the
  // target page can read them. navigate() serializes params into the URL.
  const initialParams = parsedLocation.params;
  // Ensure the shared Clerk instance is loaded before the router checks
  // authentication on gated studio pages. Without this, ensureStudioAccess
  // in router.js calls waitForClerk() before ClerkProvider has set
  // window.Clerk, causing a false "not signed in" redirect.
  // This is a no-op for landing/auth pages (no Clerk gate) and dev bypass.
  // The Beam-backed apps (isAppPage) whose pages pick up the sign-in when it arrives open without waiting for Clerk, which loads behind
  // them.
  const openAppAtOnce = isAppPage(initialPage);
  // Saved items kept on this browser while signed out go to the first account that signs in, whichever way it does.
  onClerkSignedIn(() => claimSavedItemsIfSignedIn());
  // API keys follow the account: saved/removed keys are mirrored to it, and signing in restores them (src/lib/apiKeySync.js).
  // Never in the local-development bypass, whose placeholder key is not a real one.
  if (!isDevBypass) {
    initAccountKeySync();
    onClerkSignedIn((userId) => { syncKeysWithAccount(userId); });
  }
  if (!isDevBypass && initialPage !== 'landing' && !['signin','signup','forgot-password','reset-password','account','profile'].includes(initialPage)) {
    try {
      const clerkReady = ensureClerkLoaded();
      if (openAppAtOnce && await appOpensBeforeClerk(initialPage)) {
        clerkReady.catch((err) => console.warn('[App] Clerk preload failed, continuing anyway:', err.message));
      } else {
        await clerkReady;
      }
    } catch (err) {
      console.warn('[App] Clerk preload failed, continuing anyway:', err.message);
    }
  }
  navigate(initialPage, initialParams, { history: 'replace' });
  preloadAppsWhenIdle();

  // Show the provider API key setup popup once when the user lands in the app.
  // Gated per-session so it doesn't re-appear on every in-app navigation, and
  // skipped during local dev auth-bypass (a placeholder key is already seeded).
  if (isDevBypass) {
    console.info('[App] Dev auth bypass active — skipping setup popup.');
  } else if (skipsSetupPopup(initialPage)) {
    // Apps that open with nothing over them (src/lib/setupPopupRoutes.js). The flag is left unset so the popup can
    // still appear the next time the user lands on another studio.
  } else {
    showSetupModalOnce();
  }

} catch (error) {
  console.error('[App] Fatal initialization error:', error);
  
  // Track fatal error
  analytics.trackError('fatal_init', error.message);
  
  document.body.innerHTML = `
    <div style="display: flex; align-items: center; justify-content: center; height: 100vh; background: #000; color: #fff; flex-direction: column; padding: 20px; text-align: center;">
      <div style="font-size: 48px; margin-bottom: 20px;">😕</div>
      <h1 style="color: #ff4444; margin-bottom: 20px;">Application Error</h1>
      <p style="color: #aaa; max-width: 600px; margin-bottom: 20px;">${escapeHtml(error.message)}</p>
      <p style="color: #666; font-size: 12px; margin-bottom: 20px;">Please try refreshing the page. If the problem persists, clear your browser cache.</p>
      <button onclick="location.reload()" style="padding: 12px 24px; background: #3b82f6; border: none; border-radius: 8px; color: white; cursor: pointer; font-weight: bold;">Reload Page</button>
    </div>
  `;
}
})();

/**
 * Fetches the Beam-backed apps' code once the browser has nothing else to do, so opening one later shows it at once. Skipped when the
 * visitor has asked their browser to save data.
 */
function preloadAppsWhenIdle() {
  try {
    if (navigator.connection?.saveData) return;
  } catch { /* not supported: preload anyway */ }
  const run = () => { preloadAppPages().catch(() => {}); };
  if (typeof window.requestIdleCallback === 'function') window.requestIdleCallback(run, { timeout: 5000 });
  else setTimeout(run, 2000);
}

/**
 * Show the provider API key setup popup exactly once per browser session.
 * Uses sessionStorage so reloading the tab won't re-trigger it, but a fresh
 * session will. Users can also reopen it anytime from the Settings action.
 *
 * Skips the popup entirely if the user already has API keys stored, in this browser or on their account. It decides after
 * the sign-in sync (waiting up to a few seconds for it), not before: the sync restores this account's keys, and removes keys
 * another account left in a shared browser, which must not count as this person's.
 */
async function showSetupModalOnce() {
  const SESSION_FLAG = 'setup_popup_shown';
  try {
    await whenAccountKeysSynced();
    // If keys are already configured, never show the setup popup again.
    if (apiKeyManager.hasAnyKey()) {
      console.info('[App] API keys already configured — skipping setup popup.');
      return;
    }
    if (sessionStorage.getItem(SESSION_FLAG)) return;
    sessionStorage.setItem(SESSION_FLAG, '1');
  } catch {
    // If storage is unavailable, fall back to showing it only once per load.
    if (window.__setupPopupShown) return;
    window.__setupPopupShown = true;
  }
  import('./components/SettingsModal.js').then(({ SettingsModal }) => {
    // A studio (e.g. MuAPI Studio) may already have opened the same window: never stack a second one.
    if (document.querySelector('[data-api-keys-modal]')) return;
    document.body.appendChild(SettingsModal());
  }).catch((err) => {
    console.warn('[App] Failed to open setup popup', err);
  });
}

window.addEventListener('navigate', (e) => {
  if (e.detail.page === 'settings') {
    import('./components/SettingsModal.js').then(({ SettingsModal }) => {
      // Two quick clicks both reach this point before the first window exists: never stack a second one.
      if (document.querySelector('[data-api-keys-modal]')) return;
      document.body.appendChild(SettingsModal());
    });
  } else {
    navigate(e.detail.page);
  }
});

// Wrap navigate to add mobile menu cleanup - use a function wrapper instead of reassignment
const wrapNavigate = (navigateFn) => {
  return (page, params) => {
    // Remove any existing mobile menu before navigation
    const existingMobileMenu = document.querySelector('[data-mobile-menu]');
    if (existingMobileMenu) {
      existingMobileMenu.classList.add('opacity-0', 'pointer-events-none');
      setTimeout(() => existingMobileMenu.remove(), 300);
    }
    return navigateFn(page, params);
  };
};

const timelineModalRoot = document.createElement('div');
timelineModalRoot.id = 'timeline-modal-root';
timelineModalRoot.style.cssText = 'position:fixed;inset:0;z-index:9999;pointer-events:none;';
document.body.appendChild(timelineModalRoot);

const activeTimelineModal = {
  instance: null,
  container: null,
  unmount() {
    if (this.container && this.container.parentNode) {
      this.container.parentNode.removeChild(this.container);
    }
    this.container = null;
    this.instance = null;
  },
};

async function renderParentTimelineModal(modal, props = {}) {
  try {
    activeTimelineModal.unmount();
    const app = document.querySelector('#app');
    if (!app) return;
    const container = document.createElement('div');
    container.style.cssText = 'position:fixed;inset:0;z-index:9999;display:flex;align-items:center;justify-content:center;padding:16px;pointer-events:auto;';
    const overlay = document.createElement('div');
    overlay.style.cssText = 'position:absolute;inset:0;background:rgba(0,0,0,0.75);backdrop-filter:blur(4px);';
    const content = document.createElement('div');
    content.style.cssText = 'position:relative;z-index:1;max-width:520px;width:100%;max-height:88vh;overflow:auto;border-radius:24px;border:1px solid rgba(255,255,255,0.08);background:linear-gradient(180deg,#0b0f1920,#0a0d16f0);box-shadow:0 20px 60px rgba(0,0,0,0.45);';
    overlay.addEventListener('click', () => activeTimelineModal.unmount());
    container.appendChild(overlay);
    container.appendChild(content);
    app.appendChild(container);
    activeTimelineModal.container = container;

    if (modal === 'personalization') {
      content.innerHTML = '<div style="padding:32px 24px;color:#fff;"><h2 style="margin:0 0 8px;">Personalizer</h2><p style="color:rgba(255,255,255,0.55);margin:0;">The Personalization modal is not available in this build.</p></div>';
      return;
    }

    if (modal === 'token-editor') {
      const { default: TokenEditor } = await import('../components/TokenEditor.jsx');
      content.innerHTML = '';
      const { createRoot } = await import('react-dom/client').catch(() => ({}));
      const root = createRoot?.(content);
      if (root) {
        activeTimelineModal.instance = { root };
        try {
          const mod = await import('react');
          root.render(mod.createElement(TokenEditor, {
            onTokensChange: (tokens) => console.log('[TokenEditor]', tokens),
            initialTokens: props.tokens || {}
          }));
        } catch (err) {
          content.innerHTML = '<div style="padding:32px 24px;color:#fff;"><h2 style="margin:0 0 8px;">Tokens</h2><p style="color:rgba(255,255,255,0.55);margin:0;">Token editor requires React runtime.</p></div>';
          console.warn('[TimelineModalBridge] React unavailable for TokenEditor modal', err);
        }
      } else {
        content.innerHTML = '<div style="padding:32px 24px;color:#fff;"><h2 style="margin:0 0 8px;">Tokens</h2><p style="color:rgba(255,255,255,0.55);margin:0;">Token editor will load once React is mounted.</p></div>';
      }
      return;
    }

    if (modal === 'batch-generator') {
      content.innerHTML = '<div style="padding:32px 24px;color:#fff;"><h2 style="margin:0 0 8px;">Batch Generator</h2><p style="color:rgba(255,255,255,0.55);margin:0;">Select a base video and import contacts before running batch generation.</p></div>';
      return;
    }

    if (modal === 'social-publisher') {
      content.innerHTML = '<div style="padding:32px 24px;color:#fff;"><h2 style="margin:0 0 8px;">Social Publisher</h2><p style="color:rgba(255,255,255,0.55);margin:0;">Connect a platform account to publish from the timeline.</p></div>';
      return;
    }

    content.innerHTML = `<div style="padding:32px 24px;color:#fff;"><h2 style="margin:0 0 8px;font-weight:700;">${String(modal)}</h2><p style="color:rgba(255,255,255,0.55);margin:0;">Modal coming online.</p></div>`;
  } catch (err) {
    console.error('[TimelineModalBridge] Failed to show modal', modal, err);
    activeTimelineModal.unmount();
  }
}

window.addEventListener('timeline:open-modal', (event) => {
  try {
    const { modal, props = {} } = event.detail || {};
    if (modal) {
      renderParentTimelineModal(modal, props);
    }
  } catch (err) {
    console.warn('[TimelineModalBridge] Failed to route modal request', err);
  }
});

// Note: The wrapper is applied inside initRouter in the router module
// Expose navigate globally for debugging
window.navigate = navigate;

// Mount the React modal SYSTEM (StoreProvider + ModalContainer). Open modals
// by ID via window.openModal(id) / modal.store — rendered through ModalContainer.
// Dynamically imported so the modal graph loads AFTER main.js body runs and can
// never abort core app init.
import('./mountModalSystem.jsx')
  .then(({ default: mountModalSystem }) => mountModalSystem())
  .catch((err) => console.error('[ModalSystem] mount failed', err));

// Dev-only: allow signing in from the console without the real login UI.
// Usage: await window.devLogin()
if (import.meta.env.DEV) {
  import('./lib/devAuth.js').then(({ devLogin }) => {
    window.devLogin = devLogin;

    // Auto sign-in on load when dev credentials are configured, so you skip
    // the other monorepo app's auth pages entirely. No-op if already signed in.
    if (import.meta.env.VITE_DEV_USER_EMAIL && import.meta.env.VITE_DEV_USER_PASSWORD) {
      devLogin().catch((err) => {
        console.warn('[Dev] auto sign-in skipped:', err.message);
      });
    }
  });
}
