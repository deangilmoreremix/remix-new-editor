// @vitest-environment jsdom
/**
 * The SmartSales AI coaching dashboard (Phase 18): the fourth studio tab. It reads GET /api/host/training-summary with the
 * pod session, shows the member's finished calls, the coach's skill categories, the academy progress stored in this browser
 * and deterministic next exercises. These tests fake the network: loading, data, empty, locked (no session yet), error and
 * Retry, the academy store, the deterministic recommendations, the practice payloads, and the tab integration.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../lib/studioChrome.js', () => ({ mountStudioChrome: vi.fn() }));
vi.mock('../lib/clerkInit.js', () => ({ ensureClerkLoaded: vi.fn(async () => window.Clerk) }));
vi.mock('../components/UpgradePrompt.js', () => ({ default: vi.fn(async () => false) }));
// The page pushes the customer's key on frame load; unrelated to the dashboard, and it would add a fetch to these counts.
vi.mock('../lib/smartsalesKeySync.js', () => ({
  installSmartSalesKeySync: vi.fn(() => ({ run: vi.fn(), stop: vi.fn() })),
}));

import { SmartSalesDashboard } from '../components/SmartSalesDashboard.js';

const POD = 'https://smartsales.smartvid.app';
const SUMMARY_URL = `${POD}/api/host/training-summary`;
const ACADEMY_KEY = 'smartsales.academy.v1';
const flush = async (n = 6) => {
  for (let i = 0; i < n; i++) await new Promise((r) => setTimeout(r, 0));
};

const SUMMARY = {
  totals: { calls: 12, minutes: 96, averageScore: 74 },
  trend: [
    { at: '2026-11-01T09:00:00+00:00', score: 61 },
    { at: '2026-11-05T09:00:00+00:00', score: 68 },
    { at: '2026-11-12T09:00:00+00:00', score: 82 },
  ],
  categories: [
    { id: 'discovery', label: 'Needs discovery', score: 8.2 },
    { id: 'questions', label: 'Open questions', score: 7.1 },
    { id: 'listening', label: 'Listening and rephrasing', score: 7.8 },
    { id: 'objections', label: 'Handling objections', score: 5.4 },
    { id: 'value', label: 'Value proposition', score: 6.6 },
    { id: 'closing', label: 'Closing / next step', score: 5.9 },
    { id: 'pricing', label: 'Pricing conversations', score: 6.2 },
    { id: 'opening', label: 'Opening', score: 8.8 },
    { id: 'followup', label: 'Follow-up', score: 7.4 },
  ],
  recent: [
    {
      id: 91,
      scenarioId: 42,
      at: '2026-11-12T09:00:00+00:00',
      scenarioTitle: 'Price pushback at Northwind',
      industry: null,
      score: 82,
      objectivesMet: 2,
      objectivesTotal: 3,
    },
    {
      id: 90,
      scenarioId: 41,
      at: '2026-11-05T09:00:00+00:00',
      scenarioTitle: 'Renewal with Acme',
      industry: null,
      score: 68,
      objectivesMet: 1,
      objectivesTotal: 2,
    },
  ],
  lessons: null,
  generatedAt: '2026-11-14T10:00:00+00:00',
};

const jsonResponse = (body, { status = 200, contentType = 'application/json; charset=utf-8' } = {}) => ({
  ok: status >= 200 && status < 300,
  status,
  headers: { get: (name) => (String(name).toLowerCase() === 'content-type' ? contentType : null) },
  json: async () => body,
});

function emptyResponse() {
  return jsonResponse({
    totals: { calls: 0, minutes: 0, averageScore: 0 },
    trend: [],
    categories: [],
    recent: [],
    lessons: null,
    generatedAt: '2026-11-14T10:00:00+00:00',
  });
}

async function mount({ fetchImpl, onPractice } = {}) {
  const root = SmartSalesDashboard({ fetchImpl, onPractice });
  document.body.appendChild(root);
  await flush();
  return root;
}

const stateOf = (root) => root.dataset.dashboardState;
const metric = (root, id) => root.querySelector(`[data-metric="${id}"]`);

beforeEach(() => {
  document.body.innerHTML = '';
  window.history.replaceState({}, '', '/smartsales');
  localStorage.clear();
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('SmartSalesDashboard: states', () => {
  it('shows a loading state, then every figure the API returns', async () => {
    let resolve;
    const pending = new Promise((r) => { resolve = r; });
    const fetchImpl = vi.fn(() => pending);
    const root = SmartSalesDashboard({ fetchImpl, onPractice: vi.fn() });
    document.body.appendChild(root);

    expect(stateOf(root)).toBe('loading');
    expect(root.getAttribute('aria-busy')).toBe('true');
    expect(root.textContent).toContain('Loading your training summary');
    expect(root.querySelector('[data-dashboard-live]').getAttribute('aria-live')).toBe('polite');

    resolve(jsonResponse(SUMMARY));
    await flush();

    expect(stateOf(root)).toBe('ready');
    expect(root.getAttribute('aria-busy')).toBe('false');
    expect(root.querySelector('[data-dashboard-live]').textContent).toBe('Training summary loaded.');

    expect(metric(root, 'calls').querySelector('dd').dataset.metricValue).toBe('12');
    expect(metric(root, 'minutes').querySelector('dd').dataset.metricValue).toBe('96');
    expect(metric(root, 'average').querySelector('dd').textContent).toContain('74');
    expect(metric(root, 'average').querySelector('dd').textContent).toContain('100');

    const improvement = metric(root, 'improvement');
    expect(improvement.dataset.direction).toBe('up');
    expect(improvement.querySelector('dd').dataset.metricValue).toBe('21');
    expect(improvement.textContent).toContain('First 61 → latest 82');
    expect(improvement.textContent).toContain('improving');

    expect(root.querySelectorAll('[data-category]')).toHaveLength(9);
    expect(root.querySelector('[data-category="objections"]').textContent).toContain('Handling objections');
    expect(root.querySelector('[data-category="objections"]').textContent).toContain('5.4/10');
    expect(root.querySelector('[data-category="objections"] [role="progressbar"]').getAttribute('aria-valuenow')).toBe('5.4');

    expect(root.querySelectorAll('[data-academy-track]')).toHaveLength(3);

    const rows = root.querySelectorAll('[data-call-id]');
    expect(rows).toHaveLength(2);
    expect(rows[0].textContent).toContain('Price pushback at Northwind');
    expect(rows[0].textContent).toContain('82/100');
    expect(rows[0].textContent).toContain('2/3 objectives met');
    expect(rows[0].querySelector('time').getAttribute('datetime')).toBe('2026-11-12T09:00:00+00:00');
    expect(root.textContent).toContain('Scores are training evaluations');
  });

  it('shows the empty state, with a way to start a practice call and no invented figures', async () => {
    const onPractice = vi.fn();
    const root = await mount({ fetchImpl: vi.fn(async () => emptyResponse()), onPractice });

    expect(stateOf(root)).toBe('empty');
    expect(root.textContent).toContain('No practice calls yet');
    expect(root.querySelector('[data-metric]')).toBeNull();
    expect(root.querySelectorAll('[data-category]')).toHaveLength(0);
    expect(root.querySelector('[data-dashboard-live]').textContent).toBe('No practice calls yet');

    root.querySelector('[data-dashboard-start]').click();
    expect(onPractice).toHaveBeenCalledTimes(1);
    expect(onPractice).toHaveBeenCalledWith({ source: 'dashboard' });
  });

  it('treats a missing pod session (401 or the app login page) as locked, never an error', async () => {
    const unauthorized = await mount({ fetchImpl: vi.fn(async () => jsonResponse({ error: 'not_signed_in' }, { status: 401 })) });
    expect(stateOf(unauthorized)).toBe('locked');
    expect(unauthorized.textContent).toContain('Sign in to see your progress');
    expect(unauthorized.querySelector('[data-dashboard-start]')).not.toBeNull();
    expect(unauthorized.querySelector('[data-dashboard-retry]')).toBeNull();

    document.body.innerHTML = '';
    const loginPage = await mount({
      fetchImpl: vi.fn(async () => jsonResponse('<html>login</html>', { contentType: 'text/html; charset=utf-8' })),
    });
    expect(stateOf(loginPage)).toBe('locked');
    expect(loginPage.textContent).not.toContain('Could not load');
  });

  it('shows an error with Retry, and Retry loads the summary', async () => {
    const fetchImpl = vi.fn()
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce(jsonResponse(SUMMARY));
    const root = await mount({ fetchImpl, onPractice: vi.fn() });

    expect(stateOf(root)).toBe('error');
    expect(root.textContent).toContain('Could not load your progress');
    expect(root.querySelector('[data-dashboard-live]').textContent).toMatch(/Retry is available/);
    expect(root.querySelector('[data-metric]')).toBeNull();

    root.querySelector('[data-dashboard-retry]').click();
    await flush();

    expect(stateOf(root)).toBe('ready');
    expect(fetchImpl).toHaveBeenCalledTimes(2);
    expect(metric(root, 'calls').querySelector('dd').dataset.metricValue).toBe('12');
  });

  it('treats a non-JSON success as locked, not as data', async () => {
    const root = await mount({
      fetchImpl: vi.fn(async () => jsonResponse(null, { contentType: 'text/html' })),
    });
    expect(stateOf(root)).toBe('locked');
  });
});

describe('SmartSalesDashboard: academy progress and recommendations', () => {
  it('reflects the academy store: completed modules, track progress and the next module', async () => {
    localStorage.setItem(ACADEMY_KEY, JSON.stringify({
      version: 1,
      completed: { l01: true, l02: true },
      checks: {},
      activeTrack: 'beginner',
      activeLesson: 'l02',
    }));
    const root = await mount({ fetchImpl: vi.fn(async () => jsonResponse(SUMMARY)), onPractice: vi.fn() });

    expect(root.querySelector('[data-academy-total]').dataset.academyTotal).toBe('2/22');
    expect(root.querySelector('[data-academy-total]').textContent).toContain('2 of 22 modules complete (9%)');
    expect(root.querySelector('[data-academy-track="beginner"]').textContent).toContain('2/8');
    expect(root.querySelector('[data-academy-track="intermediate"]').textContent).toContain('0/7');
    expect(root.querySelector('[data-academy-track="advanced"]').textContent).toContain('0/7');
    expect(root.querySelector('[data-recommendation="lesson:l03"]')).not.toBeNull();
  });

  it('recommends the weakest categories then the next uncompleted lesson, deterministically', async () => {
    const first = await mount({ fetchImpl: vi.fn(async () => jsonResponse(SUMMARY)), onPractice: vi.fn() });
    const keys = (root) => [...root.querySelectorAll('[data-recommendation]')].map((node) => node.dataset.recommendation);
    expect(keys(first)).toEqual(['category:objections', 'category:closing', 'lesson:l01']);
    expect(first.querySelector('[data-recommendation="category:objections"]').textContent).toContain('Work on Handling objections');

    document.body.innerHTML = '';
    const second = await mount({ fetchImpl: vi.fn(async () => jsonResponse(SUMMARY)), onPractice: vi.fn() });
    expect(keys(second)).toEqual(keys(first));
    expect(second.textContent).toBe(first.textContent);
  });

  it('sends the recommended scenario through onPractice with the dashboard source', async () => {
    const onPractice = vi.fn();
    const root = await mount({ fetchImpl: vi.fn(async () => jsonResponse(SUMMARY)), onPractice });

    root.querySelector('[data-recommendation-action="category:objections"]').click();
    expect(onPractice).toHaveBeenCalledWith({
      industryId: 'attorneys',
      objectionId: 'bad-previous-experience',
      difficulty: 'advanced',
      source: 'dashboard',
    });

    onPractice.mockClear();
    root.querySelector('[data-recommendation-action="lesson:l01"]').click();
    expect(onPractice).toHaveBeenCalledWith(expect.objectContaining({
      lessonId: 'l01',
      industryId: 'accountants',
      source: 'dashboard',
    }));
  });

  it('practises a past call again with its scenarioId', async () => {
    const onPractice = vi.fn();
    const root = await mount({ fetchImpl: vi.fn(async () => jsonResponse(SUMMARY)), onPractice });

    const again = root.querySelector('[data-call-id="91"] [data-practice-again]');
    expect(again.disabled).toBe(false);
    again.click();

    expect(onPractice).toHaveBeenCalledTimes(1);
    expect(onPractice).toHaveBeenCalledWith({ scenarioId: 42, source: 'dashboard' });
  });

  it('disables the actions when no practice handler is given', async () => {
    const root = await mount({ fetchImpl: vi.fn(async () => jsonResponse(SUMMARY)) });
    expect(root.querySelector('[data-practice-again]').disabled).toBe(true);
    expect(root.querySelector('[data-recommendation-action]').disabled).toBe(true);
  });
});

describe('SmartSalesPage: the Progress tab', () => {
  function fakeClerk({ signedIn = true, features = [], legacy = false } = {}) {
    const listeners = new Set();
    const clerk = {
      loaded: true,
      listeners,
      user: null,
      session: null,
      addListener(cb) { listeners.add(cb); return () => listeners.delete(cb); },
      emit() { for (const cb of [...listeners]) cb({ user: clerk.user, session: clerk.session }); },
      signIn() {
        clerk.user = { id: 'user_1', publicMetadata: legacy ? { legacy_access: true } : {} };
        clerk.session = { getToken: vi.fn(async () => 'clerk-jwt'), checkAuthorization: ({ feature }) => features.includes(feature) };
      },
      signOut() { clerk.user = null; clerk.session = null; },
    };
    if (signedIn) clerk.signIn();
    return clerk;
  }

  it('adds a Progress tab that fetches the summary with credentials and leaves the practice preview alone', async () => {
    window.Clerk = fakeClerk({ signedIn: false });
    const fetchMock = vi.fn(async (url) => {
      if (url === SUMMARY_URL) return jsonResponse(SUMMARY);
      throw new Error(`unexpected fetch ${url}`);
    });
    vi.stubGlobal('fetch', fetchMock);

    const { SmartSalesPage } = await import('../components/SmartSalesPage.js');
    const page = SmartSalesPage();
    document.body.appendChild(page);
    await flush();

    expect(page.querySelector('#ssai-tab-dashboard')).not.toBeNull();
    expect(page.querySelector('#ssai-tab-dashboard').textContent).toBe('Progress');
    expect(fetchMock).not.toHaveBeenCalled();
    expect(page.querySelector('iframe')).toBeNull();

    page.querySelector('#ssai-tab-dashboard').click();
    await flush();

    expect(page.querySelector('#ssai-tab-dashboard').getAttribute('aria-selected')).toBe('true');
    expect(page.querySelector('#ssai-panel-dashboard').hidden).toBe(false);
    expect(page.querySelector('[data-smartsales-dashboard]')).not.toBeNull();
    expect(page.querySelector('#ssai-panel-dashboard').textContent).toContain('Your training progress');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe(SUMMARY_URL);
    expect(init.credentials).toBe('include');
    expect(page.querySelector('iframe')).toBeNull();
    expect(page.querySelector('[data-smartsales-status]').textContent).toBe('Preview — unlock SmartSales AI to practise calls');

    // Coming back refreshes the figures, so a call finished in the app shows up; the practice preview is still untouched.
    page.querySelector('#ssai-tab-academy').click();
    page.querySelector('#ssai-tab-dashboard').click();
    await flush();
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(page.querySelector('#ssai-panel-dashboard').textContent).toContain('Your training progress');
    expect(page.querySelector('iframe')).toBeNull();

    page.cleanup();
  });

  it('sends a replayed scenario into the practice tab with the dashboard context', async () => {
    const exchange = `${POD}/api/host/sso/exchange?token=abc&brand=remix`;
    window.Clerk = fakeClerk({ features: ['smartsalesai'] });
    const fetchMock = vi.fn(async (url) => {
      if (url === '/.netlify/functions/smartsales-session') return jsonResponse({ url: exchange });
      if (url === SUMMARY_URL) return jsonResponse(SUMMARY);
      throw new Error(`unexpected fetch ${url}`);
    });
    vi.stubGlobal('fetch', fetchMock);

    const { SmartSalesPage } = await import('../components/SmartSalesPage.js');
    const page = SmartSalesPage();
    document.body.appendChild(page);
    await flush();
    page.querySelector('#ssai-tab-practice').click();
    await flush();
    expect(page.querySelector('iframe')).not.toBeNull();

    page.querySelector('#ssai-tab-dashboard').click();
    await flush();
    page.querySelector('[data-call-id="91"] [data-practice-again]').click();
    await flush();

    expect(page.querySelector('#ssai-tab-practice').getAttribute('aria-selected')).toBe('true');
    const src = new URL(page.querySelector('iframe').src);
    expect(src.searchParams.get('scenarioId')).toBe('42');
    expect(src.searchParams.get('source')).toBe('dashboard');
    // Two: the first entry, then a fresh link for the new context — a sign-in token is single-use, so replaying the old one
    // would be refused by the pod.
    expect(fetchMock.mock.calls.filter(([url]) => url === '/.netlify/functions/smartsales-session')).toHaveLength(2);

    page.cleanup();
  });
});
