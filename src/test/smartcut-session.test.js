// @vitest-environment jsdom
// Signing out of SmartVid must end the SmartChat editor's own session, whether or not SmartChat is on screen.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const EDITOR = 'https://editor.example.test';
let listeners;
let clerk;
let fetchImpl;

async function load() {
  vi.resetModules();
  return import('../lib/smartcutSession.js');
}
const settle = () => new Promise((resolve) => setTimeout(resolve, 20));
const logout = [`${EDITOR}/_gate/logout`, { method: 'POST', credentials: 'include', mode: 'no-cors', keepalive: true }];

beforeEach(() => {
  localStorage.clear();
  listeners = new Set();
  clerk = {
    loaded: true,
    user: { id: 'user_1' },
    addListener(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    emit(user) { this.user = user; for (const fn of listeners) fn({ user }); },
  };
  window.Clerk = clerk;
  fetchImpl = vi.fn(async () => new Response(null));
  vi.stubGlobal('fetch', fetchImpl);
});
afterEach(() => { vi.unstubAllGlobals(); delete window.Clerk; });

describe('SmartCut sign-out', () => {
  it('logs out of the editor, once, when Clerk signs out', async () => {
    const m = await load();
    m.rememberSmartcutSession(EDITOR, 'user_1');
    await settle();
    clerk.emit(undefined); // Clerk's in-between state
    expect(fetchImpl).not.toHaveBeenCalled();
    clerk.emit(null);
    clerk.emit(null);
    await settle();
    expect(fetchImpl.mock.calls).toEqual([logout]);
  });

  it('logs out on a later page load when the sign-out reloaded the page first', async () => {
    (await load()).rememberSmartcutSession(EDITOR, 'user_1');
    listeners.clear();
    clerk.user = null;
    await (await load()).watchSmartcutSignOut();
    await settle();
    expect(fetchImpl.mock.calls).toEqual([logout]);
  });

  it('logs out the previous account when another one is signed in', async () => {
    const m = await load();
    m.rememberSmartcutSession(EDITOR, 'user_1');
    await m.smartcutUserChanged({ id: 'user_2' });
    expect(fetchImpl.mock.calls).toEqual([logout]);
  });

  it('tries again later if the logout did not reach the editor', async () => {
    const m = await load();
    m.rememberSmartcutSession(EDITOR, 'user_1');
    fetchImpl.mockRejectedValueOnce(new TypeError('offline'));
    await m.smartcutUserChanged(null);
    await m.smartcutUserChanged(null);
    await m.smartcutUserChanged(null);
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });

  it('does nothing for someone who never opened SmartChat', async () => {
    clerk.user = null;
    await (await load()).watchSmartcutSignOut();
    expect(listeners.size).toBe(0);
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});

describe('other studios', () => {
  it('make no SmartChat session request when opened', async () => {
    vi.resetModules();
    const { initRouter, navigate } = await import('../lib/router.js');
    const area = document.createElement('main');
    document.body.appendChild(area);
    initRouter(area, () => {});
    await navigate('videotools');
    await settle();
    expect(fetchImpl.mock.calls.map(([url]) => String(url)).filter((url) => url.includes('smartcut'))).toEqual([]);
  });
});
