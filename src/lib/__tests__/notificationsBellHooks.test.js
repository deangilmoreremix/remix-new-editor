// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createNotificationsBell } from '../notificationsBell.js';

const client = (n) => ({ rpc: vi.fn(async () => ({ data: n, error: null })) });
const tick = () => new Promise((r) => setTimeout(r, 0));
function fakeRealtime() {
  const state = { handlers: [] };
  const rc = { channel: vi.fn(() => { const ch = { on: (t, f, fn) => { state.handlers.push(fn); return ch; }, subscribe: (cb) => { cb?.('SUBSCRIBED'); return ch; } }; return ch; }), removeChannel: vi.fn(async () => {}) };
  state.getRealtime = async () => ({ client: rc, userId: 'user_1', token: 't' });
  return state;
}
beforeEach(() => { document.body.innerHTML = ''; });

describe('bell hooks for the notification center', () => {
  it('a click opens the center instead of the Projects panel', async () => {
    const onOpen = vi.fn(); const navigate = vi.fn();
    const bell = createNotificationsBell({ getClient: async () => client(1), isSignedIn: () => true, navigate, onOpen });
    await tick(); bell.element.click();
    expect(onOpen).toHaveBeenCalledWith(bell.element); expect(navigate).not.toHaveBeenCalled();
    bell.destroy();
  });
  it('without onOpen the old behaviour is unchanged', async () => {
    const navigate = vi.fn();
    const bell = createNotificationsBell({ getClient: async () => client(1), isSignedIn: () => true, navigate });
    await tick(); bell.element.click(); expect(navigate).toHaveBeenCalledWith('timeline'); bell.destroy();
  });
  it('a live insert goes to the host (which presents it once) and the inline toast stays off', async () => {
    const rt = fakeRealtime(); const onInsertRow = vi.fn();
    const bell = createNotificationsBell({ getClient: async () => client(0), isSignedIn: () => true, getRealtime: rt.getRealtime, onInsertRow });
    await tick(); await tick();
    rt.handlers.forEach((h) => h({ new: { id: 'n1', type: 'new_lead', title: 'Ann', read_at: null, dedupe_key: 'k' } })); await tick(); await tick();
    expect(onInsertRow).toHaveBeenCalledWith(expect.objectContaining({ id: 'n1', dedupe_key: 'k' }));
    expect(document.body.querySelector('[aria-live=polite]')).toBeNull();
    bell.destroy();
  });
  it('a host callback that throws never breaks the bell', async () => {
    const rt = fakeRealtime();
    const bell = createNotificationsBell({ getClient: async () => client(0), isSignedIn: () => true, getRealtime: rt.getRealtime, onInsertRow: () => { throw new Error('x'); }, onCount: () => { throw new Error('y'); } });
    await tick(); await tick();
    expect(() => rt.handlers.forEach((h) => h({ new: { id: 'n', read_at: null } }))).not.toThrow(); await tick();
    bell.destroy();
  });
  it('setCount shows the host\'s number and reports counts', async () => {
    const onCount = vi.fn();
    const bell = createNotificationsBell({ getClient: async () => client(0), isSignedIn: () => true, onCount });
    await tick(); bell.setCount(5);
    expect(bell.element.querySelector('[role=status]').textContent).toBe('5'); expect(onCount).toHaveBeenLastCalledWith(5);
    bell.setCount(-2); expect(bell._count()).toBe(0); bell.destroy();
  });
});
