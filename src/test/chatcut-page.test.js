// @vitest-environment jsdom
/**
 * The ChatCut page has no sign-in page of its own. Signed-out visitors and accounts without access get a short card whose button opens the
 * shared UpgradePrompt; everyone else gets their own editor in a frame once netlify/functions/chatcut-session.js returns a signed URL.
 * These tests fake Clerk, the function and the UpgradePrompt (no network).
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

vi.mock('../lib/studioChrome.js', () => ({ mountStudioChrome: vi.fn() }));
vi.mock('../lib/clerkInit.js', () => ({ ensureClerkLoaded: vi.fn(async () => window.Clerk) }));
vi.mock('../components/UpgradePrompt.js', () => ({ default: vi.fn(async () => false) }));

const POD = 'https://chatcut.smartvid.app';
const URL1 = `${POD}/__sso?token=abc`;
const flush = async (n = 4) => { for (let i = 0; i < n; i++) await new Promise((r) => setTimeout(r, 0)); };
let page;

function fakeClerk({ signedIn = true, loaded = true } = {}) {
  const listeners = new Set();
  const clerk = {
    loaded,
    user: null,
    session: null,
    addListener(cb) { listeners.add(cb); return () => listeners.delete(cb); },
    emit() { for (const cb of [...listeners]) cb({ user: clerk.user, session: clerk.session }); },
    signIn(id = 'user_1') {
      clerk.user = { id };
      clerk.session = { getToken: vi.fn(async () => 'clerk-jwt') };
    },
    signOut() { clerk.user = null; clerk.session = null; },
  };
  if (signedIn) clerk.signIn();
  return clerk;
}
const respond = (status, body) => vi.fn(async () => ({ ok: status === 200, status, json: async () => body }));

async function mount() {
  const { ChatCutPage } = await import('../components/ChatCutPage.js');
  page = ChatCutPage();
  document.body.appendChild(page);
  await flush();
  return page;
}
const card = () => page.querySelector('[data-chatcut-card]');
const status = () => page.querySelector('[data-chatcut-status]')?.textContent;
const frame = () => page.querySelector('iframe');
const loadFrame = async () => { frame().dispatchEvent(new window.Event('load')); await flush(); };
const upgradePrompt = async () => (await import('../components/UpgradePrompt.js')).default;

beforeEach(async () => {
  document.body.innerHTML = '';
  const UpgradePrompt = await upgradePrompt();
  UpgradePrompt.mockReset();
  UpgradePrompt.mockResolvedValue(false);
});
afterEach(() => { page?.cleanup?.(); delete window.Clerk; vi.unstubAllGlobals(); });

describe('requestSignInUrl', () => {
  it('asks the server with the Clerk token and returns the URL, or the error code', async () => {
    const { requestSignInUrl } = await import('../components/ChatCutPage.js');
    const clerk = fakeClerk();
    const ok = respond(200, { url: URL1 });
    expect(await requestSignInUrl(clerk, ok)).toEqual({ url: URL1 });
    expect(ok).toHaveBeenCalledWith('/.netlify/functions/chatcut-session', { method: 'POST', headers: { Authorization: 'Bearer clerk-jwt' } });
    expect(await requestSignInUrl(clerk, respond(403, { error: 'not_entitled' }))).toEqual({ error: 'not_entitled' });
    expect(await requestSignInUrl(clerk, respond(500, {}))).toEqual({ error: 'http_500' });
    expect(await requestSignInUrl(clerk, vi.fn(async () => { throw new Error('down'); }))).toEqual({ error: 'network' });
    expect(await requestSignInUrl(fakeClerk({ signedIn: false }), vi.fn())).toEqual({ error: 'signed_out' });
  });
});

describe('ChatCutPage', () => {
  it('shows the Unlock card to a signed-out visitor: no server call, no frame, no login form of its own', async () => {
    window.Clerk = fakeClerk({ signedIn: false });
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    await mount();
    expect(card().dataset.mode).toBe('locked');
    expect(status()).toMatch(/SmartVideo account/);
    expect(page.querySelector('input, form')).toBeNull();
    expect(frame()).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('links to the AGPL source for everyone', async () => {
    window.Clerk = fakeClerk({ signedIn: false });
    await mount();
    const link = page.querySelector('[data-chatcut-source]');
    expect(link.href).toMatch(/apps\/video-agent-studio$/);
    expect(link.rel).toBe('noopener');
  });

  it('says it is checking while Clerk is still loading, not Unlock', async () => {
    window.Clerk = fakeClerk({ signedIn: false, loaded: false });
    await mount();
    expect(card().dataset.mode).toBe('opening');
    expect(status()).toBe('Checking your sign-in…');
  });

  it('opens the editor in a frame for a signed-in account, and swaps the card out when the frame has loaded', async () => {
    window.Clerk = fakeClerk();
    const fetchMock = respond(200, { url: URL1 });
    vi.stubGlobal('fetch', fetchMock);
    await mount();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(frame().src).toBe(URL1);
    expect(frame().title).toBe('ChatCut');
    expect(card()).not.toBeNull();
    await loadFrame();
    expect(card()).toBeNull();
  });

  it('falls back to the Unlock card when the server says the account has no access, and the button opens the UpgradePrompt', async () => {
    window.Clerk = fakeClerk();
    vi.stubGlobal('fetch', respond(403, { error: 'not_entitled' }));
    await mount();
    expect(card().dataset.mode).toBe('locked');
    expect(frame()).toBeNull();
    page.querySelector('[data-chatcut-action]').click();
    await flush();
    const UpgradePrompt = await upgradePrompt();
    expect(UpgradePrompt).toHaveBeenCalledWith(expect.objectContaining({ feature: 'ChatCut' }));
  });

  it('shows a note and Retry for an account with access whose editor did not open, and Retry asks again', async () => {
    window.Clerk = fakeClerk();
    const fetchMock = vi.fn()
      .mockResolvedValueOnce({ ok: false, status: 503, json: async () => ({ error: 'not_configured' }) })
      .mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ url: URL1 }) });
    vi.stubGlobal('fetch', fetchMock);
    await mount();
    expect(card().dataset.mode).toBe('error');
    expect(status()).toBe('ChatCut is not set up on this site yet.');
    page.querySelector('[data-chatcut-action]').click();
    await flush();
    expect(frame().src).toBe(URL1);
  });

  it('drops the frame and locks when the person signs out', async () => {
    const clerk = fakeClerk();
    window.Clerk = clerk;
    vi.stubGlobal('fetch', respond(200, { url: URL1 }));
    await mount();
    await loadFrame();
    clerk.signOut();
    clerk.emit();
    await flush();
    expect(frame()).toBeNull();
    expect(card().dataset.mode).toBe('locked');
  });

  it('never keeps one person\'s frame for the next person who signs in', async () => {
    const clerk = fakeClerk();
    window.Clerk = clerk;
    const fetchMock = vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ url: `${POD}/__sso?token=${clerk.user.id}` }) }));
    vi.stubGlobal('fetch', fetchMock);
    await mount();
    expect(frame().src).toContain('token=user_1');
    clerk.signOut();
    clerk.signIn('user_2');
    clerk.emit();
    await flush();
    expect(page.querySelectorAll('iframe')).toHaveLength(1);
    expect(frame().src).toContain('token=user_2');
  });

  it('asks again when its own frame reports an ended session, at most 3 times a minute, and ignores anyone else', async () => {
    window.Clerk = fakeClerk();
    const fetchMock = respond(200, { url: URL1 });
    vi.stubGlobal('fetch', fetchMock);
    await mount();
    const msg = (origin, source, type = 'chatcut:reauth') => window.dispatchEvent(new window.MessageEvent('message', { origin, source, data: { type } }));
    msg('https://evil.example', frame().contentWindow);
    msg(POD, window);
    msg(POD, frame().contentWindow, 'other');
    await flush();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    for (let i = 0; i < 3; i++) { msg(POD, frame().contentWindow); await flush(); }
    expect(fetchMock).toHaveBeenCalledTimes(4);
    msg(POD, frame().contentWindow);
    await flush();
    expect(frame()).toBeNull();
    expect(card().dataset.mode).toBe('error');
  });
});
