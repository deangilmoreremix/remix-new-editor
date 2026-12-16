import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SmartWarmupAIStudio, isNotEntitledMessage } from '../SmartWarmupAIStudio.js';

const flush = async () => { for (let i = 0; i < 8; i += 1) await new Promise((r) => setTimeout(r, 0)); };
const res = (text = '') => ({ ok: true, text: async () => text });

function stubNetwork() {
  let release;
  const health = new Promise((resolve) => { release = () => resolve(res()); });
  vi.stubGlobal('fetch', vi.fn(async (url) => {
    const u = String(url);
    if (u.endsWith('/smartwarmupai-app/index.html')) return res('<script src="/smartwarmupai-app/x.js">');
    if (u.endsWith('/smartwarmupai-help/index.html')) return res('<a href="/smartwarmupai-help/">');
    if (u.endsWith('/config.js')) return res('window.__WARMBLY_ENV__ = { DEMO: "0", HOST_SESSION: "1" };');
    if (u.endsWith('/smartwarmupai-api/health')) return health;
    return { ok: false, status: 404, text: async () => '' };
  }));
  return release;
}

const frame = (el, k) => el.querySelector(`iframe[data-frame="${k}"]`);
const status = (el) => el.querySelector('[data-swai-status]').textContent;
const refusal = { source: 'smartwarmupai', type: 'not_entitled' };

describe('isNotEntitledMessage', () => {
  const app = {};
  const origin = 'https://smartvid.app';
  it('accepts only the dashboard frame on this origin saying not_entitled', () => {
    expect(isNotEntitledMessage({ source: app, origin, data: refusal }, app, origin)).toBe(true);
    expect(isNotEntitledMessage({ source: {}, origin, data: refusal }, app, origin)).toBe(false);
    expect(isNotEntitledMessage({ source: app, origin: 'https://evil.example', data: refusal }, app, origin)).toBe(false);
    expect(isNotEntitledMessage({ source: app, origin, data: { source: 'smartwarmupai', type: 'other' } }, app, origin)).toBe(false);
    expect(isNotEntitledMessage({ source: app, origin, data: refusal }, undefined, origin)).toBe(false);
  });
});

describe('SmartWarmupAIStudio when the backend refuses paid access', () => {
  beforeEach(() => { document.cookie = '__client_uat=1733000000; path=/'; });
  // The studio's own cleanup runs even when a test fails part way, so no listener outlives its test.
  let el;
  afterEach(() => {
    el?.cleanup();
    el = undefined;
    vi.restoreAllMocks(); vi.unstubAllGlobals(); document.body.innerHTML = ''; document.cookie = '__client_uat=; path=/; max-age=0';
  });

  it('goes back to the sample screens with Unlock, and stays there, when the dashboard reports not_entitled', async () => {
    const release = stubNetwork();
    let notify = () => {};
    // Clerk in the browser says "bought" (e.g. a stale claim); the server says otherwise and wins.
    vi.stubGlobal('Clerk', { loaded: true, user: { publicMetadata: { legacy_access: true } }, addListener: (cb) => { notify = cb; return () => {}; } });
    el = SmartWarmupAIStudio();
    document.body.append(el);
    release();
    await flush();
    expect(frame(el, 'app').src).toContain('swai_demo=0');

    window.dispatchEvent(new window.MessageEvent('message', { data: refusal, origin: window.location.origin, source: frame(el, 'app').contentWindow }));
    await flush();
    expect(frame(el, 'app').src).toContain('swai_demo=1');
    expect(status(el)).toMatch(/sample data.*Unlock/);

    notify(); // a Clerk token refresh must not take them back to live data
    await flush();
    expect(frame(el, 'app').src).toContain('swai_demo=1');
  });

  it('ignores the same words from anywhere but the dashboard frame', async () => {
    const release = stubNetwork();
    vi.stubGlobal('Clerk', { loaded: true, user: { publicMetadata: { legacy_access: true } } });
    el = SmartWarmupAIStudio();
    document.body.append(el);
    release();
    await flush();
    window.dispatchEvent(new window.MessageEvent('message', { data: refusal, origin: window.location.origin, source: window }));
    await flush();
    expect(frame(el, 'app').src).toContain('swai_demo=0');
  });

  it('never gets stuck going live when something throws, and Try again still works', async () => {
    const release = stubNetwork();
    const cookie = Object.getOwnPropertyDescriptor(window.Document.prototype, 'cookie');
    let broken = true;
    vi.spyOn(document, 'cookie', 'get').mockImplementation(function get() {
      if (broken) throw new Error('storage blocked');
      return cookie.get.call(this);
    });
    vi.stubGlobal('Clerk', { loaded: true, user: { publicMetadata: { legacy_access: true } } });
    el = SmartWarmupAIStudio();
    document.body.append(el);
    await flush();
    expect(status(el)).toMatch(/could not connect.*Try again/);

    broken = false;
    release();
    el.querySelector('[data-swai-status] button').click();
    await flush();
    expect(frame(el, 'app').src).toContain('swai_demo=0');
  });
});
