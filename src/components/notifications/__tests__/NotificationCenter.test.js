// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';
import { createNotificationCenter, relTime, dayGroup } from '../NotificationCenter.js';

const ROWS = [
  { id: 'a', title: 'New lead captured', summary: 'Ana signed up', category: 'leads', priority: 'high', created_at: new Date().toISOString(), read_at: null, archived_at: null, action_url: '/leads?id=1' },
  { id: 'b', title: '<img src=x onerror="window.__xss=1">', summary: '<b>bold</b>', category: 'system', priority: 'normal', created_at: new Date(Date.now() - 86400000 * 2).toISOString(), read_at: '2026-01-01', archived_at: null, action_url: null },
];

function setup({ rows = ROWS.map((r) => ({ ...r })), hasMore = false } = {}) {
  const store = {
    total: 1, byCategory: { leads: 1 }, categories: [],
    list: vi.fn(async () => ({ rows, hasMore })), refresh: vi.fn(), subscribe: vi.fn(() => () => {}),
    markRead: vi.fn(async ([r]) => { r.read_at = 'now'; }), markUnread: vi.fn(async ([r]) => { r.read_at = null; }),
    archive: vi.fn(async ([r]) => { r.archived_at = 'now'; }), restore: vi.fn(async () => {}), remove: vi.fn(async () => {}),
    markAllRead: vi.fn(async () => {}), clearHistory: vi.fn(async () => {}),
  };
  let prefs = { toasts: true, desktop: true, vibrate: true, badge: true, highPriorityOnly: false, sound: { enabled: true, volume: 0.6, silent: false, categories: {} } };
  const notifications = { getPrefs: () => prefs, setPrefs: vi.fn((p) => { prefs = { ...prefs, ...p, sound: { ...prefs.sound, ...(p.sound || {}) } }; return prefs; }), sound: { play: vi.fn() }, notify: vi.fn() };
  const upsert = vi.fn(async () => ({ error: null }));
  const client = { from: () => ({ upsert, select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { dnd_until: null }, error: null }) }) }) }) };
  const navigate = vi.fn();
  const store2 = {}; const mem = { getItem: (k) => store2[k] ?? null, setItem: (k, v) => { store2[k] = String(v); }, removeItem: (k) => { delete store2[k]; } };
  const anchor = document.createElement('button'); document.body.appendChild(anchor);
  const env = { Notification: { permission: 'default', requestPermission: vi.fn(async () => 'granted') }, navigator: { userAgent: 'Chrome', vibrate: () => true }, sessionStorage: mem, location: { hash: '#/image' }, CustomEvent, dispatchEvent: vi.fn() };
  const center = createNotificationCenter({ store, notifications, navigate, getClient: async () => client, getUserId: () => 'u1', env });
  return { center, store, notifications, navigate, anchor, env, upsert, mem };
}
const flush = () => new Promise((r) => setTimeout(r, 0));
const click = (el) => el.dispatchEvent(new MouseEvent('click', { bubbles: true }));
const q = (sel) => document.querySelector(sel);

afterEach(() => { document.body.innerHTML = ''; delete window.__xss; });

describe('helpers', () => {
  it('relTime and dayGroup', () => {
    const now = Date.now();
    expect(relTime(new Date(now - 5000).toISOString(), now)).toBe('just now');
    expect(relTime(new Date(now - 5 * 60000).toISOString(), now)).toBe('5m ago');
    expect(relTime(new Date(now - 3 * 3600000).toISOString(), now)).toBe('3h ago');
    expect(relTime('nope')).toBe('');
    expect(dayGroup(new Date().toISOString())).toBe('Today');
    expect(dayGroup(new Date(Date.now() - 86400000).toISOString())).toBe('Yesterday');
    expect(dayGroup(new Date(Date.now() - 40 * 86400000).toISOString())).toBe('Earlier');
  });
});

describe('list', () => {
  it('opens on the bell, loads the first page, groups by day and shows an unread marker', async () => {
    const s = setup(); s.center.toggle(s.anchor); await flush();
    expect(s.center.isOpen()).toBe(true);
    expect(s.store.list).toHaveBeenCalledWith(expect.objectContaining({ category: 'all', archived: false, offset: 0 }));
    expect(q('[role=dialog]').textContent).toContain('New lead captured'); expect(q('[role=dialog]').textContent).toContain('Today');
    expect(q('[aria-label=Unread]')).toBeTruthy();
  });
  it('shows stored text as text, never as HTML', async () => {
    const s = setup(); s.center.toggle(s.anchor); await flush();
    expect(q('img[src=x]')).toBeNull(); expect(window.__xss).toBeUndefined();
    expect(q('[role=dialog]').textContent).toContain('<img src=x onerror="window.__xss=1">');
  });
  it('filters by category, priority and search through the store', async () => {
    const s = setup(); s.center.toggle(s.anchor); await flush();
    click([...document.querySelectorAll('button[aria-pressed]')].find((b) => b.textContent.startsWith('Leads')));
    await flush(); expect(s.store.list).toHaveBeenLastCalledWith(expect.objectContaining({ category: 'leads', offset: 0 }));
    const sel = q('select[aria-label=Priority]'); sel.value = 'urgent'; sel.dispatchEvent(new Event('change', { bubbles: true }));
    await flush(); expect(s.store.list).toHaveBeenLastCalledWith(expect.objectContaining({ priority: 'urgent', category: 'leads' }));
    const read = q('select[aria-label="Read state"]'); read.value = 'unread'; read.dispatchEvent(new Event('change', { bubbles: true }));
    await flush(); expect(s.store.list).toHaveBeenLastCalledWith(expect.objectContaining({ unread: true }));
    vi.useFakeTimers(); const search = q('input[type=search]'); search.value = 'ana'; search.dispatchEvent(new Event('input', { bubbles: true })); vi.advanceTimersByTime(350); vi.useRealTimers();
    await flush(); expect(s.store.list).toHaveBeenLastCalledWith(expect.objectContaining({ search: 'ana' }));
  });
  it('shows an empty message, an error, and load more', async () => {
    const e = setup({ rows: [] }); e.center.toggle(e.anchor); await flush(); expect(q('[role=dialog]').textContent).toContain('all caught up');
    document.body.innerHTML = '';
    const m = setup({ hasMore: true }); m.center.toggle(m.anchor); await flush();
    const more = [...document.querySelectorAll('button')].find((b) => b.textContent === 'Load more'); expect(more).toBeTruthy();
    click(more); await flush(); expect(m.store.list).toHaveBeenLastCalledWith(expect.objectContaining({ offset: 2 }));
    document.body.innerHTML = '';
    const bad = setup(); bad.store.list.mockRejectedValue(new Error('boom')); bad.center.toggle(bad.anchor); await flush();
    expect(q('[role=alert]').textContent).toBe('boom');
  });
});

describe('actions', () => {
  it('mark read / unread, archive and delete call the store and update the list', async () => {
    const s = setup(); s.center.toggle(s.anchor); await flush();
    click(q('button[aria-label="Mark as read: New lead captured"]')); await flush();
    expect(s.store.markRead).toHaveBeenCalledTimes(1); expect(q('button[aria-label="Mark as unread: New lead captured"]')).toBeTruthy();
    click(q('button[aria-label="Archive: New lead captured"]')); await flush();
    expect(s.store.archive).toHaveBeenCalledTimes(1); expect(q('[role=dialog]').textContent).not.toContain('New lead captured');
    click([...document.querySelectorAll('button[aria-label^="Delete"]')][0]); await flush();
    expect(s.store.remove).toHaveBeenCalledTimes(1);
  });
  it('mark all read', async () => {
    const s = setup(); s.center.toggle(s.anchor); await flush();
    click([...document.querySelectorAll('button')].find((b) => b.textContent === 'Mark all read')); await flush();
    expect(s.store.markAllRead).toHaveBeenCalled();
  });
  it('the detail view opens an unread item as read, and "Open" goes to a legacy alert via the editor', async () => {
    const s = setup(); s.center.toggle(s.anchor); await flush();
    click(q('[data-nc-open="b"]')); await flush();
    expect(q('[role=dialog]').textContent).toContain('Status'); expect(s.store.markRead).not.toHaveBeenCalled(); // already read
    click([...document.querySelectorAll('button')].find((b) => b.textContent === 'Open'));
    expect(s.mem.getItem('remix_open_projects')).toBe('1'); expect(s.navigate).toHaveBeenCalledWith('timeline'); expect(s.center.isOpen()).toBe(false);
  });
  it('an alert with a link opens that same-site link; an unsafe link is never followed', async () => {
    const s = setup(); const clicked = []; const orig = window.HTMLAnchorElement.prototype.click;
    window.HTMLAnchorElement.prototype.click = function () { clicked.push(this.getAttribute('href')); };
    s.center.toggle(s.anchor); await flush(); click(q('[data-nc-open="a"]')); await flush();
    expect(s.store.markRead).toHaveBeenCalled();
    click([...document.querySelectorAll('button')].find((b) => b.textContent === 'Open'));
    expect(clicked).toEqual(['/leads?id=1']);
    document.body.innerHTML = '';
    const evil = setup({ rows: [{ ...ROWS[0], id: 'e', action_url: '//evil.example/x' }] }); clicked.length = 0;
    evil.center.toggle(evil.anchor); await flush(); click(q('[data-nc-open="e"]')); await flush();
    click([...document.querySelectorAll('button')].find((b) => b.textContent === 'Open'));
    expect(clicked).toEqual([]); expect(evil.navigate).toHaveBeenCalledWith('timeline');
    window.HTMLAnchorElement.prototype.click = orig;
  });
});

describe('keyboard and accessibility', () => {
  it('Escape closes and returns focus to the bell; arrows move between items', async () => {
    const s = setup(); s.anchor.focus(); s.center.toggle(s.anchor); await flush();
    const items = [...document.querySelectorAll('[data-nc-open]')]; items[0].focus();
    items[0].dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true })); expect(document.activeElement).toBe(items[1]);
    items[1].dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true })); expect(document.activeElement).toBe(items[0]);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(s.center.isOpen()).toBe(false); expect(document.activeElement).toBe(s.anchor);
  });
  it('a function anchor is resolved when the center closes, not when it opens', async () => {
    const s = setup(); const later = document.createElement('button'); document.body.appendChild(later);
    let target = s.anchor; const pick = vi.fn(() => target);
    s.center.toggle(pick); await flush();
    expect(pick).not.toHaveBeenCalled(); // nothing resolved yet
    target = later; // e.g. the top bar came back and the mirror bell is hidden
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(pick).toHaveBeenCalledTimes(1); expect(document.activeElement).toBe(later);
  });
  it('a function anchor that throws or returns nothing never breaks closing', async () => {
    const s = setup(); s.center.toggle(() => { throw new Error('gone'); }); await flush();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); expect(s.center.isOpen()).toBe(false);
    s.center.toggle(() => null); await flush();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); expect(s.center.isOpen()).toBe(false);
  });
  it('is a labelled dialog; expand makes it modal; every control has a name', async () => {
    const s = setup(); s.center.toggle(s.anchor); await flush();
    const dlg = q('[role=dialog]'); expect(dlg.getAttribute('aria-label')).toBe('Notifications'); expect(dlg.getAttribute('aria-modal')).toBe('false');
    click(q('button[aria-label=Expand]')); expect(q('[role=dialog]').getAttribute('aria-modal')).toBe('true');
    for (const b of document.querySelectorAll('[role=dialog] button')) expect((b.getAttribute('aria-label') || b.textContent).trim().length).toBeGreaterThan(0);
  });
  it('the live list refreshes when the store changes while open', async () => {
    const s = setup(); const cb = s.store.subscribe.mock.calls[0][0]; s.center.toggle(s.anchor); await flush();
    const n = s.store.list.mock.calls.length; vi.useFakeTimers(); cb({}); vi.advanceTimersByTime(500); vi.useRealTimers(); await flush();
    expect(s.store.list.mock.calls.length).toBe(n + 1);
  });
});

describe('settings', () => {
  const openSettings = async (s) => { s.center.toggle(s.anchor); await flush(); click(q('button[aria-label="Notification settings"]')); await flush(); };
  it('toggles are saved per device and the controls reflect the browser permission', async () => {
    const s = setup(); await openSettings(s);
    const box = (label) => [...document.querySelectorAll('label')].find((l) => l.textContent.startsWith(label)).querySelector('input');
    expect(q('[role=dialog]').textContent).toContain('Not allowed yet.');
    box('Silent mode').click(); expect(s.notifications.setPrefs).toHaveBeenCalledWith({ sound: { silent: true } });
    box('Only high-priority').click(); expect(s.notifications.setPrefs).toHaveBeenCalledWith({ highPriorityOnly: true });
    click([...document.querySelectorAll('button')].find((b) => b.textContent === 'Allow desktop notifications')); await flush();
    expect(s.env.Notification.requestPermission).toHaveBeenCalledTimes(1);
  });
  it('a denied browser permission explains how to fix it and never offers another prompt', async () => {
    const s = setup(); s.env.Notification.permission = 'denied'; await openSettings(s);
    expect(q('[role=dialog]').textContent).toContain('blocked'); expect([...document.querySelectorAll('button')].some((b) => b.textContent === 'Allow desktop notifications')).toBe(false);
  });
  it('previews sounds, sends a local test notification, and Do Not Disturb saves for the signed-in owner', async () => {
    const s = setup(); await openSettings(s);
    click([...document.querySelectorAll('button')].find((b) => b.textContent === 'Preview: new lead')); expect(s.notifications.sound.play).toHaveBeenCalledWith('lead', { force: true });
    click([...document.querySelectorAll('button')].find((b) => b.textContent === 'Send a test notification'));
    expect(s.notifications.notify).toHaveBeenCalledWith(expect.objectContaining({ persist: false, type: 'system.test' }));
    click([...document.querySelectorAll('button')].find((b) => b.textContent.startsWith('Pause push and e-mail'))); await flush();
    expect(s.upsert).toHaveBeenCalledWith({ clerk_user_id: 'u1', dnd_until: expect.stringMatching(/^\d{4}-/) }, { onConflict: 'clerk_user_id' });
    expect(q('[role=status]').textContent).toContain('Do Not Disturb is on');
  });
  it('clearing history asks twice', async () => {
    const s = setup(); await openSettings(s);
    const b = [...document.querySelectorAll('button')].find((x) => x.textContent === 'Clear notification history');
    click(b); expect(s.store.clearHistory).not.toHaveBeenCalled(); click(b); await flush(); expect(s.store.clearHistory).toHaveBeenCalled();
  });
});
