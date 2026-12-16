import { describe, it, expect, vi } from 'vitest';
import { getPermission, requestPermission, permissionHelp, needsHomeScreenInstall, watchPermission } from '../permission.js';

const win = (over = {}) => ({ Notification: { permission: 'default', requestPermission: vi.fn(async () => 'granted') }, navigator: { userAgent: 'Mozilla/5.0 Chrome/120', maxTouchPoints: 0 }, ...over });

describe('permission', () => {
  it('reports unsupported / default / granted / denied', () => {
    expect(getPermission({})).toBe('unsupported');
    expect(getPermission(win())).toBe('default');
    expect(getPermission(win({ Notification: { permission: 'granted' } }))).toBe('granted');
    expect(getPermission(win({ Notification: { permission: 'denied' } }))).toBe('denied');
  });
  it('asks only when the state is "default", and never again after a denial', async () => {
    const w = win();
    expect(await requestPermission(w)).toBe('granted');
    expect(w.Notification.requestPermission).toHaveBeenCalledTimes(1);
    const denied = win({ Notification: { permission: 'denied', requestPermission: vi.fn() } });
    expect(await requestPermission(denied)).toBe('denied');
    expect(denied.Notification.requestPermission).not.toHaveBeenCalled();
    const granted = win({ Notification: { permission: 'granted', requestPermission: vi.fn() } });
    expect(await requestPermission(granted)).toBe('granted');
    expect(granted.Notification.requestPermission).not.toHaveBeenCalled();
    expect(await requestPermission({})).toBe('unsupported');
  });
  it('a rejected prompt falls back to the current state', async () => {
    const w = win({ Notification: { permission: 'default', requestPermission: vi.fn(async () => { throw new Error('x'); }) } });
    expect(await requestPermission(w)).toBe('default');
  });
  it('detects iOS outside the Home Screen app', () => {
    const ios = (standalone) => ({ navigator: { userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0) Safari', standalone }, matchMedia: () => ({ matches: false }) });
    expect(needsHomeScreenInstall(ios(false))).toBe(true);
    expect(needsHomeScreenInstall(ios(true))).toBe(false);
    expect(needsHomeScreenInstall(win())).toBe(false);
    expect(permissionHelp({ ...ios(false), Notification: { permission: 'default' } })).toMatch(/Home Screen/);
  });
  it('gives browser-specific help for a denied permission and none when granted', () => {
    expect(permissionHelp(win({ Notification: { permission: 'granted' } }))).toBeNull();
    expect(permissionHelp(win({ Notification: { permission: 'denied' } }))).toMatch(/lock icon/);
    expect(permissionHelp(win({ Notification: { permission: 'denied' }, navigator: { userAgent: 'Firefox/120' } }))).toMatch(/permissions icon/);
    expect(permissionHelp(win({ Notification: { permission: 'denied' }, navigator: { userAgent: 'Version/17 Safari/605' } }))).toMatch(/Safari Settings/);
    expect(permissionHelp({})).toMatch(/does not support/);
  });
  it('watchPermission follows the Permissions API and stops on unsubscribe', async () => {
    let handler; const status = { addEventListener: (_, h) => { handler = h; }, removeEventListener: vi.fn() };
    const w = win({ navigator: { userAgent: 'x', permissions: { query: async () => status } } });
    const cb = vi.fn(); const off = watchPermission(cb, w);
    await Promise.resolve(); await Promise.resolve();
    w.Notification.permission = 'granted'; handler();
    expect(cb).toHaveBeenCalledWith('granted');
    off(); expect(status.removeEventListener).toHaveBeenCalled();
    expect(() => watchPermission(cb, {})()).not.toThrow();
  });
});
