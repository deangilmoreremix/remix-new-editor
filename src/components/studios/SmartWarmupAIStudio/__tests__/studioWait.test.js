import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SmartWarmupAIStudio } from '../SmartWarmupAIStudio.js';

const flush = async () => { for (let i = 0; i < 8; i += 1) await new Promise((r) => setTimeout(r, 0)); };
const res = (text = '') => ({ ok: true, text: async () => text });

// The backend is "asleep": its health request stays pending until released.
function stubNetwork({ config = res('window.__WARMBLY_ENV__ = { DEMO: "0", HOST_SESSION: "1" };') } = {}) {
  let release;
  const health = new Promise((resolve) => { release = () => resolve(res()); });
  vi.stubGlobal('fetch', vi.fn(async (url) => {
    const u = String(url);
    if (u.endsWith('/smartwarmupai-app/index.html')) return res('<script src="/smartwarmupai-app/x.js">');
    if (u.endsWith('/smartwarmupai-help/index.html')) return res('<a href="/smartwarmupai-help/">');
    if (u.endsWith('/config.js')) { if (config instanceof Error) throw config; return config; }
    if (u.endsWith('/smartwarmupai-api/health')) return health;
    return { ok: false, status: 404, text: async () => '' };
  }));
  return release;
}

const buyer = { loaded: true, user: { publicMetadata: { legacy_access: true } } };
const visitor = { loaded: true, user: null };
const frame = (el, k) => el.querySelector(`iframe[data-frame="${k}"]`);

describe('SmartWarmupAIStudio for everyone', () => {
  // A SmartVideo (Clerk) session cookie, as a signed-in person has; tests for signed-out visitors clear it.
  beforeEach(() => { document.cookie = '__client_uat=1733000000; path=/'; });
  afterEach(() => { vi.unstubAllGlobals(); document.body.innerHTML = ''; document.cookie = '__client_uat=; path=/; max-age=0'; });

  it('shows a visitor the dashboard at once on sample data, with Sign in and no waiting screen', async () => {
    stubNetwork();
    vi.stubGlobal('Clerk', visitor);
    const el = SmartWarmupAIStudio();
    document.body.append(el);
    await flush();
    expect(frame(el, 'app').src).toContain('swai_demo=1');
    expect(frame(el, 'app').style.display).toBe('block');
    expect(el.textContent).not.toMatch(/Starting SmartWarmupAI/);
    expect(el.querySelector('[data-swai-status]').textContent).toMatch(/sample data.*Sign in/);
    expect(fetch.mock.calls.some(([u]) => String(u).endsWith('/smartwarmupai-api/health'))).toBe(false); // never wakes the backend
    el.cleanup();
  });

  it('moves a buyer who signs in on the page to live data without a reload', async () => {
    const release = stubNetwork();
    let notify = () => {};
    const clerk = { loaded: true, user: null, addListener: (cb) => { notify = cb; return () => {}; } };
    vi.stubGlobal('Clerk', clerk);
    const el = SmartWarmupAIStudio();
    document.body.append(el);
    await flush();
    expect(frame(el, 'app').src).toContain('swai_demo=1');
    clerk.user = { publicMetadata: { legacy_access: true } };
    notify();
    release();
    await flush();
    expect(frame(el, 'app').src).toContain('swai_demo=0');
    el.cleanup();
  });

  it('shows a buyer the sample screens at once, then their live data once the backend wakes, keeping the tab', async () => {
    const release = stubNetwork();
    vi.stubGlobal('Clerk', buyer);
    const el = SmartWarmupAIStudio();
    document.body.append(el);
    await flush();
    expect(frame(el, 'app').src).toContain('swai_demo=1');
    expect(frame(el, 'help')).toBeTruthy();
    expect(el.querySelector('[data-swai-status]').textContent).toMatch(/live data connects/);

    el.querySelector('button[data-tab="help"]').click();
    release();
    await flush();
    expect(frame(el, 'app').src).toContain('swai_demo=0');              // live data now
    expect(el.querySelectorAll('iframe[data-frame="app"]').length).toBe(1); // the sample frame is gone
    expect(frame(el, 'help').style.display).toBe('block');              // and the person stays on Help
    expect(el.querySelector('[data-swai-status]').style.display).toBe('none');
    el.cleanup();
  });

  it('keeps a buyer on the sample screens when the build has no live data', async () => {
    stubNetwork({ config: { ok: false, status: 404, text: async () => '' } });
    vi.stubGlobal('Clerk', buyer);
    const el = SmartWarmupAIStudio();
    document.body.append(el);
    await flush();
    expect(frame(el, 'app').src).toContain('swai_demo=1');
    expect(el.querySelector('[data-swai-status]').style.display).toBe('none');
    el.cleanup();
  });

  it('keeps a buyer on the sample screens with Try again when their live data cannot be reached', async () => {
    stubNetwork({ config: new Error('offline') });
    vi.stubGlobal('Clerk', buyer);
    const el = SmartWarmupAIStudio();
    document.body.append(el);
    await flush();
    expect(frame(el, 'app').src).toContain('swai_demo=1');
    expect(el.querySelector('[data-swai-status]').textContent).toMatch(/still starting.*Try again/);
    el.cleanup();
  });
  it('keeps the view a buyer moved to on the sample screens when their live data arrives', async () => {
    const release = stubNetwork();
    vi.stubGlobal('Clerk', buyer);
    const el = SmartWarmupAIStudio();
    document.body.append(el);
    await flush();
    const sample = frame(el, 'app');
    expect(sample.src).toContain('swai_demo=1');
    Object.defineProperty(sample, 'contentWindow', { value: { location: { pathname: '/smartwarmupai-app/app/contacts' } } });
    release();
    await flush();
    expect(frame(el, 'app').src).toContain('/smartwarmupai-app/app/contacts?swai_demo=0');
    el.cleanup();
  });
  it('keeps Try again when the config answers with a server error, instead of calling it a demo build', async () => {
    stubNetwork({ config: { ok: false, status: 503, text: async () => '' } });
    vi.stubGlobal('Clerk', buyer);
    const el = SmartWarmupAIStudio();
    document.body.append(el);
    await flush();
    expect(frame(el, 'app').src).toContain('swai_demo=1');
    expect(el.querySelector('[data-swai-status]').textContent).toMatch(/still starting.*Try again/);
    el.cleanup();
  });

  it('does not show live data to someone who signed out while the backend woke', async () => {
    const release = stubNetwork();
    const clerk = { loaded: true, user: { publicMetadata: { legacy_access: true } }, addListener: () => () => {} };
    vi.stubGlobal('Clerk', clerk);
    const el = SmartWarmupAIStudio();
    document.body.append(el);
    await flush();
    clerk.user = null;
    release();
    await flush();
    expect(frame(el, 'app').src).toContain('swai_demo=1');
    expect(el.querySelector('[data-swai-status]').textContent).toMatch(/sample data.*Sign in/);
    el.cleanup();
  });

  it('returns to the sample screens when a buyer signs out with live data showing', async () => {
    const release = stubNetwork();
    let notify = () => {};
    const clerk = { loaded: true, user: { publicMetadata: { legacy_access: true } }, addListener: (cb) => { notify = cb; return () => {}; } };
    vi.stubGlobal('Clerk', clerk);
    const el = SmartWarmupAIStudio();
    document.body.append(el);
    await flush();
    release();
    await flush();
    expect(frame(el, 'app').src).toContain('swai_demo=0');
    clerk.user = null;
    notify();
    await flush();
    expect(frame(el, 'app').src).toContain('swai_demo=1');
    expect(el.querySelector('[data-swai-status]').textContent).toMatch(/sample data.*Sign in/);
    el.cleanup();
  });

  it('still listens to Clerk when it loads after the first wait', async () => {
    vi.useFakeTimers();
    try {
      stubNetwork();
      const el = SmartWarmupAIStudio();
      document.body.append(el);
      await vi.advanceTimersByTimeAsync(20000); // past the first 15-second wait, with no Clerk on the page
      let notify = null;
      const clerk = { loaded: true, user: null, addListener: (cb) => { notify = cb; return () => {}; } };
      vi.stubGlobal('Clerk', clerk);
      await vi.advanceTimersByTimeAsync(3000);
      expect(notify).toBeTypeOf('function');
      expect(el.querySelector('[data-swai-status]').textContent).toMatch(/sample data.*Sign in/);
      el.cleanup();
    } finally {
      vi.useRealTimers();
    }
  });

  it('loads the dashboard at once for a visitor with no SmartVideo session (demo data, no wait)', async () => {
    document.cookie = '__client_uat=0; path=/';
    stubNetwork(); // the backend never answers; a signed-out visitor must not depend on it
    vi.stubGlobal('Clerk', visitor);
    const el = SmartWarmupAIStudio();
    document.body.append(el);
    await flush();
    expect(frame(el, 'app').src).toContain('swai_demo=1');
    expect(el.textContent).not.toMatch(/Starting SmartWarmupAI/);
    expect(fetch.mock.calls.some(([u]) => String(u).endsWith('/smartwarmupai-api/health'))).toBe(false);
    el.cleanup();
  });

  it('keeps a signed-in person who has not bought on the sample screens, with Unlock', async () => {
    stubNetwork();
    vi.stubGlobal('Clerk', { loaded: true, user: { publicMetadata: {} }, session: { checkAuthorization: () => false } });
    const el = SmartWarmupAIStudio();
    document.body.append(el);
    await flush();
    expect(frame(el, 'app').src).toContain('swai_demo=1');
    expect(el.querySelector('[data-swai-status]').textContent).toMatch(/sample data.*Unlock/);
    expect(fetch.mock.calls.some(([u]) => String(u).endsWith('/smartwarmupai-api/health'))).toBe(false);
    el.cleanup();
  });
});
