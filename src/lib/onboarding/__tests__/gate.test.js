// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from 'vitest';
import { shouldOpenOnboarding, rememberReturnRoute, takeReturnRoute, RETURN_KEY } from '../gate.js';
import { needsOnboarding, saveLocalAppOnboarding } from '../store.js';

const base = { page: 'video', isDev: false, hasClerk: true, shownThisSession: false, inIframe: false, forced: false };

describe('shouldOpenOnboarding', () => {
  it('opens for a signed-in app on any page of the app', () => {
    for (const page of ['image', 'apps', 'video', 'library', 'avatar', 'settings', 'academy', 'brand-dna', 'timeline', 'video-pages', 'template/abc']) {
      expect(shouldOpenOnboarding({ ...base, page }), page).toBe(true);
    }
    expect(shouldOpenOnboarding({ ...base, page: 'video?x=1' })).toBe(true);
  });
  it('never on the onboarding itself, the admin pages, or without a page', () => {
    for (const page of ['onboarding', 'onboarding?redo=1', 'admin/onboarding', '', undefined]) expect(shouldOpenOnboarding({ ...base, page }), String(page)).toBe(false);
  });
  it('once per session, never in an iframe, only with an account system', () => {
    expect(shouldOpenOnboarding({ ...base, shownThisSession: true })).toBe(false);
    expect(shouldOpenOnboarding({ ...base, inIframe: true })).toBe(false);
    expect(shouldOpenOnboarding({ ...base, hasClerk: false })).toBe(false);
  });
  it('the ?dev bypass never opens it unless the test hook is on', () => {
    expect(shouldOpenOnboarding({ ...base, isDev: true, hasClerk: false })).toBe(false);
    expect(shouldOpenOnboarding({ ...base, isDev: true, hasClerk: false, forced: true })).toBe(true);
    expect(shouldOpenOnboarding({ ...base, isDev: true, forced: true, shownThisSession: true })).toBe(false);
  });
});

describe('return route', () => {
  const mem = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; };
  it('remembers an ordinary page once, ignores the default pages and the onboarding itself', () => {
    const st = mem();
    rememberReturnRoute('library?x=1', st);
    expect(takeReturnRoute(st)).toBe('library');
    expect(takeReturnRoute(st)).toBe('');
    for (const p of ['apps', 'image', 'onboarding', 'admin/onboarding', '']) { rememberReturnRoute(p, st); expect(st.getItem(RETURN_KEY), p).toBeNull(); }
  });
});

describe('needsOnboarding: anyone who has not finished', () => {
  beforeEach(() => { try { localStorage.clear(); } catch { /* stubbed */ } });
  it('signed-out visitors are never sent (only the dev test hook looks at the guest copy)', async () => {
    expect(await needsOnboarding('')).toBe(false);
    expect(await needsOnboarding('', { guest: true })).toBe(true);
    saveLocalAppOnboarding('', { step: 6, completedAt: '2026-11-01T00:00:00Z' });
    expect(await needsOnboarding('', { guest: true })).toBe(false);
  });
  it('a signed-in person with a finished browser copy is not sent; skipped and half-way ones are', async () => {
    saveLocalAppOnboarding('u1', { step: 6, completedAt: '2026-11-01T00:00:00Z' });
    expect(await needsOnboarding('u1')).toBe(false);
    saveLocalAppOnboarding('u2', { step: 2, skippedAt: '2026-11-01T00:00:00Z' });
    expect(await needsOnboarding('u2')).toBe(true);
    saveLocalAppOnboarding('u3', { step: 4 });
    expect(await needsOnboarding('u3')).toBe(true);
  });
});
