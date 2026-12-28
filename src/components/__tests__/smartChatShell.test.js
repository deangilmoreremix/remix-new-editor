// @vitest-environment jsdom
// SmartChat shell: a deployed site signs the paid viewer into the hosted editor through /api/smartcut/session, pauses it when nobody
// is using it, and says why when it cannot open. Local development frames the configured (or localhost) address directly.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

vi.mock('../../lib/studioChrome.js', () => ({ mountStudioChrome: (el, o) => { if (o?.currentRoute) el.dataset.studio = o.currentRoute; return {}; } }));
vi.mock('../../lib/routeUrl.js', () => ({ goTo: vi.fn() }));
const upgrade = vi.fn(async () => false);
vi.mock('../../lib/clerkEntitlements.js', () => ({ openUpgradePrompt: (...args) => upgrade(...args) }));

const EDITOR = 'https://editor.example.test';
const SESSION = `${EDITOR}/_gate/exchange`;
const MIN = 60_000;

let listeners;
let clerk;
let answers;
let requests;
const mounted = [];

function fakeClerk(user = { id: 'user_1' }) {
  return {
    loaded: true,
    user,
    session: { getToken: vi.fn(async () => 'jwt') },
    openSignIn: vi.fn(),
    addListener(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    emit(next) { this.user = next; for (const fn of [...listeners]) fn({ user: next }); },
  };
}

const settle = () => vi.advanceTimersByTimeAsync(10);

/** What the gate's page and then the editor do in the frame. Returns what the shell posted to it. */
async function signInto(el) {
  const posted = vi.spyOn(frameOf(el).contentWindow, 'postMessage');
  say(el, { type: 'smartcut.exchange' });
  say(el, { type: 'smartcut.signed-in' });
  frameOf(el).dispatchEvent(new Event('load'));
  await vi.advanceTimersByTimeAsync(200);
  return posted.mock.calls;
}

async function mountShell({ dev = false, url = '', signIn = true } = {}, args) {
  vi.resetModules();
  vi.stubEnv('DEV', dev);
  vi.stubEnv('VITE_VIDEO_AGENT_STUDIO_URL', url);
  const { VideoAgentStudioShell } = await import('../VideoAgentStudioShell.js');
  const el = VideoAgentStudioShell(args);
  document.body.appendChild(el);
  mounted.push(el);
  await settle();
  if (signIn && src(el)?.startsWith(SESSION)) await signInto(el);
  return el;
}

const frameOf = (el) => el.querySelector('#va-iframe');
const src = (el) => frameOf(el).getAttribute('src');
const panel = (el) => el.querySelector('#va-error');
const shown = (el) => !panel(el).classList.contains('hidden');
const paused = (el) => shown(el) && panel(el).textContent.includes('SmartCut is paused');
const sessionRequests = () => requests.filter((r) => r.url === '/api/smartcut/session');

function say(el, data, { origin = EDITOR, source = frameOf(el).contentWindow } = {}) {
  window.dispatchEvent(new window.MessageEvent('message', { data, origin, source }));
}

function setHidden(hidden) {
  Object.defineProperty(document, 'visibilityState', { configurable: true, value: hidden ? 'hidden' : 'visible' });
  document.dispatchEvent(new Event('visibilitychange'));
}

beforeEach(() => {
  vi.useFakeTimers();
  document.body.innerHTML = '';
  localStorage.clear();
  listeners = new Set();
  clerk = fakeClerk();
  window.Clerk = clerk;
  answers = [];
  requests = [];
  upgrade.mockReset().mockResolvedValue(false);
  vi.stubGlobal('fetch', vi.fn(async (url, init) => {
    requests.push({ url: String(url), init });
    if (String(url) !== '/api/smartcut/session') return new Response(null, { status: 204 });
    const [status, body] = answers.shift() ?? [200, { url: SESSION, token: `token-${sessionRequests().length}` }];
    return new Response(JSON.stringify(body), { status });
  }));
});

afterEach(() => {
  mounted.splice(0).forEach((el) => el.cleanup());
  setHidden(false);
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  delete window.Clerk;
});

describe('SmartChat shell: opening', () => {
  it('asks for the signed-in viewer\'s address and frames it', async () => {
    const el = await mountShell();
    expect(sessionRequests()).toHaveLength(1);
    expect(sessionRequests()[0].init.method).toBe('POST');
    expect(sessionRequests()[0].init.headers.Authorization).toBe('Bearer jwt');
    expect(src(el)).toBe(SESSION);
    expect(el.querySelector('h1').textContent).toBe('SmartChat');
    expect(el.dataset.studio).toBe('smartchat');
    expect(shown(el)).toBe(false);
  });

  it('adds the project route after the exchange address', async () => {
    const el = await mountShell({}, { initialProjectId: 'p 1' });
    expect(src(el)).toBe(`${SESSION}#/editor/p%201`);
  });

  it('ignores the build-time address on a deployed site', async () => {
    const el = await mountShell({ url: 'https://other.example.test' });
    expect(src(el)).toBe(SESSION);
  });

  it('frames the configured address directly in local development, without a session', async () => {
    const el = await mountShell({ dev: true, url: 'http://localhost:6000' }, { initialProjectId: 'p 1' });
    expect(src(el)).toBe('http://localhost:6000/#/editor/p%201');
    expect(sessionRequests()).toHaveLength(0);
  });

  it('asks a signed-out visitor to sign in, without asking the server', async () => {
    clerk.user = null;
    const el = await mountShell();
    expect(sessionRequests()).toHaveLength(0);
    expect(src(el)).toBeNull();
    expect(panel(el).textContent).toContain('Sign in to use SmartChat');
    panel(el).querySelector('#va-signin').click();
    expect(clerk.openSignIn).toHaveBeenCalled();
    clerk.emit({ id: 'user_1' });
    await settle();
    expect(src(el)).toBe(SESSION);
  });

  it('says to sign in again when the server refuses the sign-in (401)', async () => {
    answers = [[401, { error: 'not_signed_in' }]];
    const el = await mountShell();
    expect(shown(el)).toBe(true);
    expect(panel(el).textContent).toContain('Sign in to use SmartChat');
  });

  it('shows the upgrade window on 403, says why, and opens after a purchase', async () => {
    answers = [[403, { error: 'not_entitled' }]];
    upgrade.mockResolvedValue(true);
    const el = await mountShell();
    expect(upgrade).toHaveBeenCalledTimes(1);
    expect(src(el)).toBe(SESSION);

    el.cleanup();
    el.remove(); // one shell on the page at a time, as in the app
    upgrade.mockReset().mockResolvedValue(false);
    answers = [[403, {}]];
    const locked = await mountShell();
    expect(upgrade).toHaveBeenCalledTimes(1);
    expect(panel(locked).textContent).toContain('SmartChat is included with SmartVideo full access');
    expect(panel(locked).querySelector('#va-unlock')).not.toBeNull();
    expect(src(locked)).toBeNull();
  });

  it('does not keep asking when the server still refuses after a purchase', async () => {
    answers = [[403, {}], [403, {}], [403, {}]];
    upgrade.mockResolvedValue(true);
    await mountShell();
    expect(upgrade).toHaveBeenCalledTimes(1);
    expect(sessionRequests()).toHaveLength(2);
  });

  it('after a 401, asks again only when the user or the session changes', async () => {
    clerk.session.id = 'sess_1';
    answers = [[401, {}]];
    const el = await mountShell();
    clerk.emit({ id: 'user_1' }); // Clerk reports often, with nothing new
    clerk.emit({ id: 'user_1' });
    await settle();
    expect(sessionRequests()).toHaveLength(1);
    clerk.session.id = 'sess_2';
    clerk.emit({ id: 'user_1' });
    await settle();
    expect(sessionRequests()).toHaveLength(2);
    expect(src(el)).toBe(SESSION);
  });

  it('says it is not available yet on 503 not_configured', async () => {
    answers = [[503, { error: 'not_configured' }]];
    const el = await mountShell();
    expect(panel(el).textContent).toContain('SmartChat is not available yet');
    expect(el.textContent).not.toMatch(/npm run/);
  });

  it('shows the error with Retry for any other failure, and Retry asks again', async () => {
    answers = [[502, { error: 'clerk_unavailable' }]];
    const el = await mountShell();
    expect(panel(el).textContent).toContain('SmartChat did not load');
    const retry = panel(el).querySelector('#va-retry');
    expect(retry.className).toMatch(/btn-primary-modern/);
    retry.click();
    await settle();
    expect(src(el)).toBe(SESSION);
    expect(shown(el)).toBe(false);
  });

  it('closes the editor when the viewer signs out, and opens a new one for another account', async () => {
    const el = await mountShell();
    clerk.emit(null);
    await settle();
    expect(src(el)).toBe('about:blank');
    expect(panel(el).textContent).toContain('Sign in to use SmartChat');
    expect(requests.some((r) => r.url === `${EDITOR}/_gate/logout`)).toBe(true);

    clerk.emit({ id: 'user_2' });
    await settle();
    expect(src(el)).toBe(SESSION);
    expect(sessionRequests()).toHaveLength(2);
  });
});

describe('SmartChat shell: signing in to the editor', () => {
  const TOKEN = (n = 1) => [{ type: 'smartcut.token', token: `token-${n}` }, EDITOR];
  const opaque = (el) => frameOf(el).style.opacity === '1';
  const tokens = (posted) => posted.mock.calls.filter(([data]) => data.type === 'smartcut.token');

  it('gives the token to the gate\'s page only when it asks, once, and never in an address', async () => {
    const el = await mountShell({ signIn: false });
    const posted = vi.spyOn(frameOf(el).contentWindow, 'postMessage');
    expect(src(el)).not.toContain('token');
    say(el, { type: 'smartcut.exchange' }, { origin: 'https://evil.example.test' });
    say(el, { type: 'smartcut.exchange' }, { source: window });
    expect(tokens(posted)).toEqual([]);
    say(el, { type: 'smartcut.exchange' });
    say(el, { type: 'smartcut.exchange' });
    expect(tokens(posted)).toEqual([TOKEN()]);
  });

  it('keeps the splash until the editor itself has loaded', async () => {
    const el = await mountShell({ signIn: false });
    frameOf(el).dispatchEvent(new Event('load')); // the gate's page
    await vi.advanceTimersByTimeAsync(200);
    expect(opaque(el)).toBe(false);
    await signInto(el);
    expect(opaque(el)).toBe(true);
  });

  it('shows the error with Retry when the token is refused or the page never answers; Retry brings a new token', async () => {
    const el = await mountShell({ signIn: false });
    say(el, { type: 'smartcut.refused' });
    expect(src(el)).toBe('about:blank');
    expect(panel(el).textContent).toContain('SmartChat did not load');
    panel(el).querySelector('#va-retry').click();
    await settle();
    const posted = await signInto(el);
    expect(posted).toContainEqual(TOKEN(2));
    expect(opaque(el)).toBe(true);

    el.cleanup();
    el.remove();
    const silent = await mountShell({ signIn: false });
    frameOf(silent).dispatchEvent(new Event('load'));
    await vi.advanceTimersByTimeAsync(30_000);
    expect(panel(silent).textContent).toContain('SmartChat did not load');
  });

  it('does not frame an address that came without a token', async () => {
    answers = [[200, { url: SESSION }]];
    const el = await mountShell();
    expect(panel(el).textContent).toContain('SmartChat did not load');
  });
});

describe('SmartChat shell: pause', () => {
  it('pauses after 5 minutes hidden, and Resume signs in again', async () => {
    const el = await mountShell();
    setHidden(true);
    await vi.advanceTimersByTimeAsync(5 * MIN - 1000);
    expect(src(el)).toBe(SESSION);
    await vi.advanceTimersByTimeAsync(11_000);
    expect(src(el)).toBe('about:blank');
    expect(paused(el)).toBe(true);
    const resume = panel(el).querySelector('#va-resume');
    expect(resume.textContent.trim()).toBe('Resume');
    setHidden(false);
    resume.click();
    await settle();
    expect(src(el)).toBe(SESSION);
    expect(shown(el)).toBe(false);
    expect(sessionRequests()).toHaveLength(2);
  });

  it('starts the hidden time over when the tab is shown again in time', async () => {
    const el = await mountShell();
    for (let i = 0; i < 2; i += 1) {
      setHidden(true);
      await vi.advanceTimersByTimeAsync(4 * MIN);
      setHidden(false);
      await vi.advanceTimersByTimeAsync(MIN);
    }
    expect(src(el)).toBe(SESSION);
  });

  it('pauses after 15 minutes without input; input on the page or in the editor counts', async () => {
    const el = await mountShell();
    await vi.advanceTimersByTimeAsync(14 * MIN);
    window.dispatchEvent(new Event('keydown'));
    await vi.advanceTimersByTimeAsync(14 * MIN);
    say(el, { type: 'smartcut.active' });
    await vi.advanceTimersByTimeAsync(14 * MIN);
    expect(src(el)).toBe(SESSION);
    await vi.advanceTimersByTimeAsync(MIN + 11_000);
    expect(paused(el)).toBe(true);
  });

  it('listens only to the editor\'s origin and only to its own frame', async () => {
    const el = await mountShell();
    await vi.advanceTimersByTimeAsync(14 * MIN);
    say(el, { type: 'smartcut.active' }, { origin: 'https://evil.example.test' });
    say(el, { type: 'smartcut.active' }, { source: window });
    say(el, { type: 'smartcut.busy', busy: true }, { origin: 'https://evil.example.test' });
    say(el, { type: 'smartcut.busy', busy: true }, { source: window });
    await vi.advanceTimersByTimeAsync(2 * MIN);
    expect(paused(el)).toBe(true);
  });

  it('never pauses while busy, and starts both clocks over when the work ends', async () => {
    const el = await mountShell();
    say(el, { type: 'smartcut.busy', busy: true });
    setHidden(true);
    await vi.advanceTimersByTimeAsync(60 * MIN);
    expect(src(el)).toBe(SESSION);
    say(el, { type: 'smartcut.busy', busy: false });
    await vi.advanceTimersByTimeAsync(4 * MIN);
    expect(src(el)).toBe(SESSION);
    await vi.advanceTimersByTimeAsync(MIN + 11_000);
    expect(paused(el)).toBe(true);
  });

  it('forgets "busy" when the frame loads a new page', async () => {
    const el = await mountShell();
    say(el, { type: 'smartcut.busy', busy: true });
    frameOf(el).dispatchEvent(new Event('load'));
    await vi.advanceTimersByTimeAsync(15 * MIN + 11_000);
    expect(paused(el)).toBe(true);
  });

  it('stops its timers and listeners when the page closes', async () => {
    const el = await mountShell();
    el.cleanup();
    mounted.length = 0;
    expect(src(el)).toBe('about:blank');
    await vi.advanceTimersByTimeAsync(20 * MIN);
    expect(shown(el)).toBe(false);
    expect(listeners.size).toBeLessThanOrEqual(1); // the app-wide sign-out watcher stays
  });
});
