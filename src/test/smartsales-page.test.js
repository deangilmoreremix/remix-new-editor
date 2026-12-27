// @vitest-environment jsdom
/**
 * SmartSales AI is free. The page has no sign-in page of its own and nothing to buy: a visitor who is not signed in gets a plain card whose
 * button opens Clerk's sign-in; any signed-in account gets everything, and Advanced AI opens while netlify/functions/smartsales-session.js
 * returns their signed URL and the pod wakes. The academy and the industry library are readable without signing in; practising from either
 * asks for a sign-in. These tests fake Clerk and the function (no network) and check the shared UpgradePrompt is never used.
 */
import 'fake-indexeddb/auto';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

vi.mock('../lib/studioChrome.js', () => ({ mountStudioChrome: vi.fn() }));
vi.mock('../lib/clerkInit.js', () => ({ ensureClerkLoaded: vi.fn(async () => window.Clerk) }));
vi.mock('../components/UpgradePrompt.js', () => ({ default: vi.fn(async () => false) }));
vi.mock('../lib/smartsalesKeySync.js', () => ({
  installSmartSalesKeySync: vi.fn(() => ({ run: vi.fn(), stop: vi.fn() })),
  removeSmartSalesKey: vi.fn(async () => ({ status: 'removed' })),
  maskKey: (key) => (typeof key === 'string' && key.trim() ? `${key.slice(0, 4)}…${key.slice(-4)}` : null),
}));

import UpgradePrompt from '../components/UpgradePrompt.js';

const POD = 'https://smartsales.smartvid.app';
const URL1 = `${POD}/api/host/sso/exchange?token=abc&brand=remix`;
const flush = async (n = 5) => { for (let i = 0; i < n; i++) await new Promise((r) => setTimeout(r, 0)); };
let page;

/** A fake Clerk: `features` are the billing features in the session, `legacy` sets legacy access. */
function fakeClerk({ signedIn = true, features = [], legacy = false } = {}) {
  const listeners = new Set();
  const clerk = {
    loaded: true,
    listeners,
    user: null,
    session: null,
    openSignIn: vi.fn(),
    addListener(cb) { listeners.add(cb); return () => listeners.delete(cb); },
    emit() { for (const cb of [...listeners]) cb({ user: clerk.user, session: clerk.session }); },
    signIn({ features: f = [], legacy: l = false } = {}) {
      clerk.user = { id: 'user_1', publicMetadata: l ? { legacy_access: true } : {} };
      clerk.session = { getToken: vi.fn(async () => 'clerk-jwt'), checkAuthorization: ({ feature }) => f.includes(feature) };
    },
    signOut() { clerk.user = null; clerk.session = null; },
  };
  if (signedIn) clerk.signIn({ features, legacy });
  return clerk;
}
const respond = (status, body) => vi.fn(async () => ({ ok: status === 200, status, json: async () => body }));

// The hosted app starts only when the customer presses "Start Advanced AI" (lazy backend: opening the tab never wakes it), so most
// tests open the tab and press the button. Pass startAdvanced: false to stop at the Start card.
async function mount({ openAdvanced = true, startAdvanced = true } = {}) {
  const { SmartSalesPage } = await import('../components/SmartSalesPage.js');
  page = SmartSalesPage();
  document.body.appendChild(page);
  await flush();
  if (openAdvanced) {
    tab('practice').click();
    await flush();
    if (startAdvanced) {
      const start = preview()?.querySelector('[data-preview-action="start"]');
      if (start && !start.hidden) {
        start.click();
        await flush();
      }
    }
  }
  return page;
}
const preview = () => page.querySelector('[data-smartsales-preview]');
const status = () => page.querySelector('[data-smartsales-status]')?.textContent;
const frame = () => page.querySelector('iframe');
const tab = (id) => page.querySelector(`#ssai-tab-${id}`);
const panel = (id) => page.querySelector(`#ssai-panel-${id}`);
const upgradePrompt = () => UpgradePrompt;

beforeEach(() => {
  document.body.innerHTML = '';
  window.history.replaceState({}, '', '/smartsales');
  UpgradePrompt.mockReset();
  UpgradePrompt.mockResolvedValue(false);
});
afterEach(() => { page?.cleanup?.(); delete window.Clerk; vi.unstubAllGlobals(); });

describe('SmartSalesPage: visitors who are not signed in', () => {
  it('shows a plain sign-in card: no sign-in form of its own, no server call, no frame', async () => {
    window.Clerk = fakeClerk({ signedIn: false });
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    await mount();
    expect(preview()).not.toBeNull();
    expect(status()).toBe('Sign in to practise calls');
    expect(page.querySelector('input[type="password"], input[type="email"], form')).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
    expect(frame()).toBeNull();
  });

  it("opens Clerk's own sign-in when a visitor clicks Sign in, and never offers a purchase", async () => {
    window.Clerk = fakeClerk({ signedIn: false });
    vi.stubGlobal('fetch', vi.fn());
    await mount();
    const action = preview().querySelector('[data-preview-action="signin"]');
    expect(action).not.toBeNull();
    expect(action.textContent).toBe('Sign in');
    action.click();
    await flush();
    expect(window.Clerk.openSignIn).toHaveBeenCalledTimes(1);
    expect(upgradePrompt()).not.toHaveBeenCalled();
    // The lessons are free to read and may use the word "plan"; the sign-in card and the tab cards must never sell anything.
    const cards = [preview(), ...page.querySelectorAll('[data-smartsales-locked]')].map((n) => n.textContent).join(' | ');
    expect(cards).not.toMatch(/Unlock|upgrade|purchase|\bbuy\b|\bplan\b|subscri/i);
  });

  it('keeps the academy and the practice library readable, but practising asks for a sign-in', async () => {
    window.Clerk = fakeClerk({ signedIn: false });
    vi.stubGlobal('fetch', vi.fn());
    await mount({ openAdvanced: false });
    tab('academy').click();
    await vi.waitFor(() => expect(panel('academy').querySelector('[data-practice]')).not.toBeNull(), { timeout: 15000 });
    expect(panel('academy').textContent.length).toBeGreaterThan(100);
    expect(panel('library').textContent.length).toBeGreaterThan(100);
    panel('academy').querySelector('[data-practice]').click();
    await flush();
    // practising lands on Free Practice, which asks a signed-out visitor to sign in (the card's button opens Clerk's own sign-in)
    expect(tab('free').getAttribute('aria-selected')).toBe('true');
    const lock = page.querySelector('[data-smartsales-locked="free"]');
    expect(lock).not.toBeNull();
    lock.querySelector('button').click();
    expect(window.Clerk.openSignIn).toHaveBeenCalled();
    expect(upgradePrompt()).not.toHaveBeenCalled();
    expect(frame()).toBeNull();
  });

  it('lets any signed-in account in, with no purchase, no billing feature and no legacy flag (it is free)', async () => {
    window.Clerk = fakeClerk({ features: [] });
    const fetchMock = respond(200, { url: URL1 });
    vi.stubGlobal('fetch', fetchMock);
    await mount();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(frame()).not.toBeNull();
    expect(upgradePrompt()).not.toHaveBeenCalled();
    expect(window.Clerk.openSignIn).not.toHaveBeenCalled();
  });
});

describe('SmartSalesPage: signed-in customers', () => {
  it('requests the session and mounts the returned URL', async () => {
    window.Clerk = fakeClerk({ features: ['smartsalesai'] });
    const fetchMock = respond(200, { url: URL1 });
    vi.stubGlobal('fetch', fetchMock);
    await mount();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('/.netlify/functions/smartsales-session');
    expect(init.method).toBe('POST');
    expect(init.headers.Authorization).toBe('Bearer clerk-jwt');
    expect(status()).toBe('Opening your SmartSales AI workspace…');
    expect(frame()).not.toBeNull();
    expect(frame().src).toBe(URL1);
    expect(frame().getAttribute('allow')).toMatch(/microphone/);
  });

  it('drops the preview once the workspace has loaded', async () => {
    window.Clerk = fakeClerk({ features: ['smartsalesai'] });
    vi.stubGlobal('fetch', respond(200, { url: URL1 }));
    await mount();
    frame().dispatchEvent(new window.Event('load'));
    await flush();
    expect(preview()).toBeNull();
  });

  it('stops saying the workspace is opening once it has loaded', async () => {
    window.Clerk = fakeClerk({ features: ['smartsalesai'] });
    vi.stubGlobal('fetch', respond(200, { url: URL1 }));
    await mount();
    expect(page.querySelector('[data-smartsales-status]').textContent).toMatch(/opening/i);
    frame().dispatchEvent(new window.Event('load'));
    await flush();
    expect(page.querySelector('[data-smartsales-status]').textContent).not.toMatch(/opening/i);
  });

  it('UI-01: one sidebar. Before the hosted app loads there is no screens menu; once it loads it takes the page, and the studio menu comes back on request', async () => {
    window.Clerk = fakeClerk({ features: ['smartsalesai'] });
    vi.stubGlobal('fetch', respond(200, { url: URL1 }));
    await mount();
    const root = page.querySelector('.ssai');
    const screens = page.querySelector('[data-smartsales-screens]');
    const toggle = page.querySelector('[data-smartsales-workspace]');
    expect(screens.hidden).toBe(true);
    expect(toggle.hidden).toBe(true);
    expect(root.dataset.workspace).not.toBe('true');
    frame().dispatchEvent(new window.Event('load'));
    await flush();
    expect(screens.hidden).toBe(false);
    expect(root.dataset.workspace).toBe('true');
    // every original screen, manager ones included, is reachable from the menu
    for (const id of ['team', 'company', 'offer', 'account']) expect(screens.querySelector(`[data-hosted-view="${id}"]`)).not.toBeNull();
    screens.querySelector('[data-hosted-view="team"]').click();
    expect(frame().src).toBe(`${POD}/team`);
    toggle.click();
    expect(root.dataset.workspace).toBe('false');
    expect(toggle.textContent).toBe('Full workspace');
  });

  it('UI-01: the studio sidebar is back on every other tab, even in full workspace', async () => {
    window.Clerk = fakeClerk({ features: ['smartsalesai'] });
    vi.stubGlobal('fetch', respond(200, { url: URL1 }));
    await mount();
    frame().dispatchEvent(new window.Event('load'));
    await flush();
    const root = page.querySelector('.ssai');
    expect(root.dataset.workspace).toBe('true');
    page.querySelector('#ssai-tab-free, [role="tab"]').click();
    expect(root.dataset.workspace).toBe('false');
  });

  it('fills the page so the hosted app is not squeezed to the tab bar', async () => {
    window.Clerk = fakeClerk({ features: ['smartsalesai'] });
    vi.stubGlobal('fetch', respond(200, { url: URL1 }));
    await mount();
    const root = page.querySelector('.ssai');
    expect(root.style.flexGrow).toBe('1');
    expect(root.style.flexBasis).toMatch(/^0/);
    expect(root.style.minHeight).toMatch(/^0/);
  });

  it('lets the long panels scroll and pads the plain views', async () => {
    window.Clerk = fakeClerk({ features: ['smartsalesai'] });
    vi.stubGlobal('fetch', respond(200, { url: URL1 }));
    await mount();
    const css = [...document.querySelectorAll('style')].map((n) => n.textContent).join('\n');
    expect(css).toMatch(/\.ssai-panel\{overflow-y:auto\}/);
    expect(css).toMatch(/#ssai-panel-academy,#ssai-panel-library\{padding:16px 20px\}/);
  });

  it('allows legacy access without the billing feature', async () => {
    window.Clerk = fakeClerk({ legacy: true });
    const fetchMock = respond(200, { url: URL1 });
    vi.stubGlobal('fetch', fetchMock);
    await mount();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(frame()).not.toBeNull();
  });

  it('shows the sign-in card when the server says the session is not signed in (never an upgrade)', async () => {
    window.Clerk = fakeClerk({ features: [] });
    vi.stubGlobal('fetch', respond(401, { error: 'not_signed_in' }));
    await mount();
    expect(frame()).toBeNull();
    expect(status()).toBe('Sign in to practise calls');
    expect(upgradePrompt()).not.toHaveBeenCalled();
  });

  it('explains an unverified email and offers Retry', async () => {
    window.Clerk = fakeClerk({ features: ['smartsalesai'] });
    vi.stubGlobal('fetch', respond(403, { error: 'email_not_verified' }));
    await mount();
    expect(status()).toMatch(/Confirm your email address/);
    const retry = page.querySelector('[data-smartsales-retry]');
    expect(retry.hidden).toBe(false);
    vi.stubGlobal('fetch', respond(200, { url: URL1 }));
    retry.click();
    await flush();
    expect(frame()).not.toBeNull();
  });

  it('shows a recoverable error on a network failure, then Retry works', async () => {
    window.Clerk = fakeClerk({ features: ['smartsalesai'] });
    vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('offline'); }));
    await mount();
    expect(status()).toMatch(/Could not open/);
    expect(page.querySelector('[data-smartsales-retry]').hidden).toBe(false);
    vi.stubGlobal('fetch', respond(200, { url: URL1 }));
    page.querySelector('[data-smartsales-retry]').click();
    await flush();
    expect(frame()).not.toBeNull();
  });

  it('never lets a stale request open a workspace after sign-out', async () => {
    window.Clerk = fakeClerk({ features: ['smartsalesai'] });
    let resolve;
    vi.stubGlobal('fetch', vi.fn(() => new Promise((r) => { resolve = r; })));
    await mount();
    window.Clerk.signOut();
    window.Clerk.emit();
    await flush();
    resolve({ ok: true, status: 200, json: async () => ({ url: URL1 }) });
    await flush();
    expect(frame()).toBeNull();
  });
});

describe('SmartSalesPage: tabs and deep links', () => {
  it('names its tabs like the OpenHiggsBolt studio and has no duplicate "This device" tab', async () => {
    window.Clerk = fakeClerk({ signedIn: false });
    vi.stubGlobal('fetch', vi.fn());
    await mount({ openAdvanced: false });
    // The studio's own tabs. (The Library has a second, nested switch, Industries / Sales scenarios, which is not a studio tab.)
    const labels = [...page.querySelectorAll('[role="tab"][id^="ssai-tab-"]')].map((n) => n.textContent.trim());
    expect(labels).toEqual(['Free Practice', 'Local AI', 'Advanced AI', 'Academy', 'Library', 'Progress', 'Settings']);
    expect(page.querySelector('[role="tab"][id*="history"]')).toBeNull();
  });

  it('switches tabs by click and by arrow keys', async () => {
    window.Clerk = fakeClerk({ signedIn: false });
    vi.stubGlobal('fetch', vi.fn());
    await mount({ openAdvanced: false });
    expect(tab('free').getAttribute('aria-selected')).toBe('true');
    tab('academy').click();
    await flush();
    expect(tab('academy').getAttribute('aria-selected')).toBe('true');
    expect(panel('academy').hidden).toBe(false);
    expect(panel('free').hidden).toBe(true);
    tab('academy').dispatchEvent(new window.KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    expect(tab('library').getAttribute('aria-selected')).toBe('true');
  });

  it('opens the academy for intent=academy and the library for intent=industry', async () => {
    window.Clerk = fakeClerk({ signedIn: false });
    vi.stubGlobal('fetch', vi.fn());
    window.history.replaceState({}, '', '/smartsales?intent=academy&lessonId=l04');
    page = (await import('../components/SmartSalesPage.js')).SmartSalesPage();
    document.body.appendChild(page);
    await flush();
    expect(tab('academy').getAttribute('aria-selected')).toBe('true');

    page.cleanup();
    document.body.innerHTML = '';
    window.history.replaceState({}, '', '/smartsales?intent=industry&industryId=dentists');
    page = (await import('../components/SmartSalesPage.js')).SmartSalesPage();
    document.body.appendChild(page);
    await flush();
    expect(tab('library').getAttribute('aria-selected')).toBe('true');
  });

  it('forwards the deep-link context to the app URL', async () => {
    window.Clerk = fakeClerk({ features: ['smartsalesai'] });
    vi.stubGlobal('fetch', respond(200, { url: URL1 }));
    window.history.replaceState({}, '', '/smartsales?intent=practice&source=leadfinder&businessId=biz_42');
    page = (await import('../components/SmartSalesPage.js')).SmartSalesPage();
    document.body.appendChild(page);
    await flush();
    expect(frame()).toBeNull(); // the link opens the Start card; the customer presses the button
    preview().querySelector('[data-preview-action="start"]').click();
    await flush();
    const src = new URL(frame().src);
    expect(src.searchParams.get('source')).toBe('leadfinder');
    expect(src.searchParams.get('businessId')).toBe('biz_42');
    expect(src.searchParams.get('token')).toBe('abc');
  });
});

describe('SmartSalesPage: security', () => {
  it('ignores a reauth message from another origin', async () => {
    window.Clerk = fakeClerk({ features: ['smartsalesai'] });
    const fetchMock = respond(200, { url: URL1 });
    vi.stubGlobal('fetch', fetchMock);
    await mount();
    const before = fetchMock.mock.calls.length;
    window.dispatchEvent(new window.MessageEvent('message', { data: { type: 'smartsales:reauth' }, origin: 'https://evil.test', source: null }));
    await flush();
    expect(fetchMock.mock.calls.length).toBe(before);
  });

  it('removes its global listener on cleanup', async () => {
    window.Clerk = fakeClerk({ signedIn: false });
    vi.stubGlobal('fetch', vi.fn());
    const remove = vi.spyOn(window, 'removeEventListener');
    await mount();
    page.cleanup();
    expect(remove).toHaveBeenCalledWith('message', expect.any(Function));
    remove.mockRestore();
  });
});

describe('SmartSalesPage: lazy hosted app and browser-only panels', () => {
  it('opening the Advanced AI tab makes no request and builds no frame: it shows a Start card, and only the button starts the app', async () => {
    window.Clerk = fakeClerk({ features: [] });
    const fetchMock = respond(200, { url: URL1 });
    vi.stubGlobal('fetch', fetchMock);
    await mount({ openAdvanced: false });
    expect(tab('free').getAttribute('aria-selected')).toBe('true');
    expect(fetchMock).not.toHaveBeenCalled();
    expect(frame()).toBeNull();
    tab('practice').click();
    await flush();
    // The tab alone: no request, no frame, a plain Start card with the cost explained.
    expect(fetchMock).not.toHaveBeenCalled();
    expect(frame()).toBeNull();
    expect(status()).toBe('Advanced AI starts when you press Start');
    const start = preview().querySelector('[data-preview-action="start"]');
    expect(start.hidden).toBe(false);
    expect(start.textContent).toBe('Start Advanced AI');
    expect(preview().textContent).toMatch(/Nothing starts until you press the button/);
    tab('free').click(); tab('practice').click();
    await flush();
    expect(fetchMock).not.toHaveBeenCalled();
    // The button: exactly one request, then the frame.
    start.click();
    await flush();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(frame()).not.toBeNull();
    start.click();
    await flush();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('a deep link to Advanced AI opens the Start card and waits: no request until the button is pressed, and the context goes with that start', async () => {
    window.history.replaceState({}, '', '/smartsales?intent=practice&source=lead-finder&businessName=Acme');
    window.Clerk = fakeClerk({ features: [] });
    const fetchMock = respond(200, { url: URL1 });
    vi.stubGlobal('fetch', fetchMock);
    await mount({ openAdvanced: false });
    await flush();
    expect(fetchMock).not.toHaveBeenCalled();
    expect(frame()).toBeNull();
    preview().querySelector('[data-preview-action="start"]').click();
    await flush();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(frame().src).toContain('businessName=Acme');
    window.history.replaceState({}, '', '/');
  });

  it('shows a sign-in card instead of the free practice for someone who is signed out', async () => {
    window.Clerk = fakeClerk({ signedIn: false });
    vi.stubGlobal('fetch', vi.fn());
    await mount({ openAdvanced: false });
    expect(page.querySelector('[data-smartsales-locked="free"]')).not.toBeNull();
    expect(page.querySelector('[data-smartsales-local]')).toBeNull();
  });

  it('mounts the React free practice for a signed-in customer without any network request', async () => {
    window.Clerk = fakeClerk({ features: ['smartsalesai'] });
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    await mount({ openAdvanced: false });
    await vi.waitFor(() => expect(page.querySelector('[data-smartsales-local]')).not.toBeNull(), { timeout: 15000 });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(frame()).toBeNull();
  });
});

describe('SmartSalesPage: no sample content in any state', () => {
  it('shows a plain sign-in card when signed out, a plain line while opening and a plain error with Retry: never a sample call, person, score or budget', async () => {
    window.Clerk = fakeClerk({ signedIn: false });
    vi.stubGlobal('fetch', vi.fn());
    await mount({ openAdvanced: false });
    const root = page.querySelector('[data-smartsales-preview]');
    const sample = /Maya|Northwind|Hidden brief|\b68\b|€|operations director/i;
    const visible = () => [...root.querySelectorAll('h2, p, button')].filter((n) => !n.hidden).map((n) => n.textContent).join(' | ');
    root.setMode('locked');
    expect(visible()).toMatch(/Sign in to use SmartSales AI/);
    expect(visible()).not.toMatch(sample);
    expect(root.querySelector('[data-preview-action="signin"]').hidden).toBe(false);
    expect(root.querySelector('[data-preview-action="retry"]').hidden).toBe(true);
    root.setMode('opening');
    expect(visible()).toMatch(/Opening your SmartSales AI workspace/);
    expect(visible()).not.toMatch(sample);
    expect(root.querySelector('[data-preview-action="signin"]').hidden).toBe(true);
    root.setMode('error');
    expect(visible()).toMatch(/Could not open your SmartSales AI workspace/);
    expect(visible()).not.toMatch(sample);
    expect(root.querySelector('[data-preview-action="retry"]').hidden).toBe(false);
    expect(page.textContent).not.toMatch(/Maya Chen|Northwind Dental/);
  });
});
