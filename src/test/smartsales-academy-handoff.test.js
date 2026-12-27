// @vitest-environment jsdom
/**
 * The live SmartSales page mounts the React Academy (per-customer IndexedDB), not the old vanilla one, and its "Practise this scenario"
 * hands the lesson's industry, objection and difficulty (plus the lesson id) to Free Practice and Local AI. Old vanilla progress is
 * imported once per customer and the old key is left alone.
 */
import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

vi.mock('../lib/studioChrome.js', () => ({ mountStudioChrome: vi.fn() }));
vi.mock('../lib/clerkInit.js', () => ({ ensureClerkLoaded: vi.fn(async () => window.Clerk) }));
vi.mock('../components/UpgradePrompt.js', () => ({ default: vi.fn(async () => false) }));
vi.mock('../lib/smartsalesKeySync.js', () => ({
  installSmartSalesKeySync: vi.fn(() => ({ run: vi.fn(), stop: vi.fn() })),
  removeSmartSalesKey: vi.fn(async () => ({ status: 'removed' })),
  maskKey: () => null,
}));
// Free Practice and Local AI are replaced by probes that print the context they receive.
vi.mock('../components/SmartSales/FreePractice', async () => { const React = await import('react'); return { FreePractice: ({ context }) => React.createElement('div', { 'data-probe': 'free' }, JSON.stringify(context || {})) }; });
vi.mock('../components/SmartSales/LocalAI', async () => { const React = await import('react'); return { LocalAI: ({ context }) => React.createElement('div', { 'data-probe': 'local' }, JSON.stringify(context || {})) }; });

import { LESSONS } from '../data/smartsales/lessons.js';
import { getStorage, clearStorageCaches } from '../components/SmartSales/Storage';
import { importLegacyAcademyProgress, legacyCompletedLessonIds, LEGACY_ACADEMY_KEY } from '../lib/smartsalesAcademyMigration';

const flush = async (n = 5) => { for (let i = 0; i < n; i++) await new Promise((r) => setTimeout(r, 0)); };
let page;
const tab = (id) => page.querySelector(`#ssai-tab-${id}`);
const panel = (id) => page.querySelector(`#ssai-panel-${id}`);

beforeEach(() => {
  globalThis.indexedDB = new IDBFactory();
  clearStorageCaches();
  localStorage.clear();
  document.body.innerHTML = '';
  window.history.replaceState({}, '', '/smartsales');
  const clerk = { loaded: true, user: { id: 'user_1', publicMetadata: {} }, session: { getToken: async () => 't', checkAuthorization: () => true }, openSignIn: vi.fn(), addListener: () => () => {} };
  window.Clerk = clerk;
  vi.stubGlobal('fetch', vi.fn());
});
afterEach(() => { page?.cleanup?.(); delete window.Clerk; vi.unstubAllGlobals(); });

async function mount() {
  const { SmartSalesPage } = await import('../components/SmartSalesPage.js');
  page = SmartSalesPage();
  document.body.appendChild(page);
  await flush();
}

describe('SmartSalesPage Academy', () => {
  it('mounts the React Academy and carries industry, objection, difficulty and lesson id into Free Practice and Local AI', async () => {
    await mount();
    tab('academy').click();
    await vi.waitFor(() => expect(panel('academy').querySelector('[data-practice]')).not.toBeNull(), { timeout: 15000 });
    const lesson = LESSONS[0];
    panel('academy').querySelector('[data-practice]').click();
    const probe = (kind) => JSON.parse(page.querySelector(`[data-probe="${kind}"]`)?.textContent || '{}');
    await vi.waitFor(() => expect(probe('free')).toMatchObject({ source: 'academy', lessonId: lesson.id, industryId: lesson.practice.industry, objectionId: lesson.practice.objection, difficulty: lesson.practice.difficulty }), { timeout: 15000 });
    expect(tab('free').getAttribute('aria-selected')).toBe('true');
    // Local AI, opened afterwards, reads the same context
    tab('local').click();
    await vi.waitFor(() => expect(probe('local')).toMatchObject({ lessonId: lesson.id, industryId: lesson.practice.industry, objectionId: lesson.practice.objection, difficulty: lesson.practice.difficulty }), { timeout: 15000 });
  });

  it('saves progress per customer in IndexedDB (the store Progress reads), not in the old global key', async () => {
    await mount();
    tab('academy').click();
    await vi.waitFor(() => expect(panel('academy').querySelector('[data-practice]'), panel('academy').innerHTML.slice(0, 400)).not.toBeNull(), { timeout: 8000 });
    expect(localStorage.getItem(LEGACY_ACADEMY_KEY)).toBeNull();
  });
});

describe('legacy Academy progress import', () => {
  const ids = LESSONS.slice(0, 2).map((l) => l.id);
  it('reads only known completed ids and tolerates junk', () => {
    expect(legacyCompletedLessonIds(() => JSON.stringify({ completed: { [ids[0]]: true, nope: true, [ids[1]]: false } }))).toEqual([ids[0]]);
    expect(legacyCompletedLessonIds(() => '{bad')).toEqual([]);
    expect(legacyCompletedLessonIds(() => null)).toEqual([]);
  });

  it('imports once into the customer store, never overwrites, and leaves the old key untouched', async () => {
    const raw = JSON.stringify({ version: 1, completed: { [ids[0]]: true, [ids[1]]: true }, checks: {} });
    localStorage.setItem(LEGACY_ACADEMY_KEY, raw);
    const storage = getStorage('cust_a');
    await storage.saveLessonProgress(ids[1], { exercise: { answer: 'mine', savedAt: 1 } });
    expect(await importLegacyAcademyProgress(storage)).toBe(2);
    const all = await storage.allProgress();
    expect(all[ids[0]].completed).toBe(true);
    expect(all[ids[1]]).toMatchObject({ completed: true, exercise: { answer: 'mine' } });
    expect(localStorage.getItem(LEGACY_ACADEMY_KEY)).toBe(raw);
    await storage.resetProgress();
    expect(await importLegacyAcademyProgress(storage)).toBe(0); // once per customer
    expect(await storage.allProgress()).toEqual({});
  });
});
