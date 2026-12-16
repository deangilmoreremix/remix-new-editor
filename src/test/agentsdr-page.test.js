// @vitest-environment jsdom
/**
 * The SmartAgentSDR page has no sign-in page. Everyone sees the app: visitors and people who have not bought it get a locked preview whose
 * every action opens the shared UpgradePrompt; buyers see the same preview while netlify/functions/smartagentsdr-session.js returns their
 * signed URL and the pod wakes, then their workspace replaces it. These tests fake Clerk, the function and the UpgradePrompt (no network).
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

vi.mock('../lib/studioChrome.js', () => ({ mountStudioChrome: vi.fn() }));
vi.mock('../lib/clerkInit.js', () => ({ ensureClerkLoaded: vi.fn(async () => window.Clerk) }));
vi.mock('../components/UpgradePrompt.js', () => ({ default: vi.fn(async () => false) }));

const POD = 'https://agentsdr.smartvid.app';
const URL1 = `${POD}/api/auth/sso/exchange?token=abc`;
const flush = async (n = 4) => { for (let i = 0; i < n; i++) await new Promise((r) => setTimeout(r, 0)); };
let page;

/** A fake Clerk: `features` are the billing features in the session, `legacy` sets legacy access. */
function fakeClerk({ signedIn = true, features = [], legacy = false } = {}) {
  const listeners = new Set();
  const clerk = {
    loaded: true,
    listeners,
    user: null,
    session: null,
    addListener(cb) { listeners.add(cb); return () => listeners.delete(cb); },
    emit() { for (const cb of [...listeners]) cb({ user: clerk.user, session: clerk.session }); },
    signIn({ features: f = [], legacy: l = false } = {}) {
      clerk.user = { id: 'user_1', publicMetadata: l ? { legacy_access: true } : {} };
      clerk.session = { getToken: vi.fn(async () => 'clerk-jwt'), checkAuthorization: ({ feature }) => f.includes(feature) };
    },
    signOut() { clerk.user = null; clerk.session = null; },
  };
  if (signedIn) clerk.signIn({ features, legacy });
  return clerk;
}
const respond = (status, body) => vi.fn(async () => ({ ok: status === 200, status, json: async () => body }));

async function mount() {
  const { AgentSDRPage } = await import('../components/AgentSDRPage.js');
  page = AgentSDRPage();
  document.body.appendChild(page);
  await flush();
  return page;
}
const preview = () => page.querySelector('[data-agentsdr-preview]');
const status = () => page.querySelector('[data-agentsdr-status]')?.textContent;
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

describe('AgentSDRPage: visitors and people who have not bought it', () => {
  it('shows a locked preview of the app to a signed-out visitor: no sign-in page, no server call, no frame', async () => {
    window.Clerk = fakeClerk({ signedIn: false });
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    await mount();
    expect(preview()).not.toBeNull();
    expect(status()).toBe('Preview — unlock SmartAgentSDR to use it');
    expect(page.textContent).not.toMatch(/Sign in to use/i);
    expect(page.querySelector('input[type="password"], input[type="email"], form')).toBeNull();
    expect(frame()).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('links to the SmartAgentSDR Help site for everyone, signed in or not', async () => {
    window.Clerk = fakeClerk({ signedIn: false });
    vi.stubGlobal('fetch', respond(200, {}));
    await mount();
    const link = page.querySelector('[data-agentsdr-help]');
    expect(link.getAttribute('href')).toBe('/smartagentsdr-help/');
    expect(link.target).toBe('_blank');
  });

  it('looks like the real app: its side menu sections and sample rows', async () => {
    window.Clerk = fakeClerk({ signedIn: false });
    vi.stubGlobal('fetch', vi.fn());
    await mount();
    const menu = page.querySelector('nav').textContent;
    for (const s of ['Analytics', 'CRM', 'Action required', 'Funnel', 'Leads', 'Sequences', 'Outreach', 'Email', 'LinkedIn', 'WhatsApp', 'Data', 'Tables', 'Prospecting', 'Settings']) expect(menu).toContain(s);
    expect(page.querySelectorAll('tbody tr').length).toBeGreaterThan(3);
  });

  it.each([
    ['a menu section', (p) => [...p.querySelectorAll('nav button')].find((b) => b.textContent.includes('Sequences'))],
    ['a sample row', (p) => p.querySelector('tbody tr td')],
    ['the Import people button', (p) => [...p.querySelectorAll('button')].find((b) => b.textContent === 'Import people')],
    ['the Unlock button', (p) => [...p.querySelectorAll('button')].find((b) => b.textContent === 'Unlock')],
  ])('opens the UpgradePrompt for SmartAgentSDR when a visitor clicks %s', async (_, pick) => {
    window.Clerk = fakeClerk({ signedIn: false });
    vi.stubGlobal('fetch', vi.fn());
    await mount();
    pick(page).click();
    await flush();
    expect(await upgradePrompt()).toHaveBeenCalledWith(expect.objectContaining({ feature: 'SmartAgentSDR', title: 'Unlock SmartAgentSDR' }));
    expect((await upgradePrompt()).mock.calls[0][0].pitch).toMatch(/sold on its own.*own Unipile/);
  });

  it('shows the locked preview to a signed-in customer who has not bought it, without asking the server', async () => {
    window.Clerk = fakeClerk({ features: ['smartvideo_full_access'] });
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    await mount();
    expect(status()).toBe('Preview — unlock SmartAgentSDR to use it');
    expect(fetchMock).not.toHaveBeenCalled();
    page.querySelector('tbody tr td').click();
    await flush();
    expect(await upgradePrompt()).toHaveBeenCalledTimes(1);
  });

  it('keeps the locked preview when the server says the customer has not bought it', async () => {
    const clerk = fakeClerk();
    delete clerk.session.checkAuthorization; // an old Clerk: only the server can tell
    window.Clerk = clerk;
    vi.stubGlobal('fetch', respond(403, { error: 'not_entitled' }));
    await mount();
    expect(status()).toBe('Preview — unlock SmartAgentSDR to use it');
    expect(frame()).toBeNull();
  });

  it('moves to the workspace without a reload when they buy it in the UpgradePrompt', async () => {
    const clerk = fakeClerk();
    window.Clerk = clerk;
    const fetchMock = respond(200, { url: URL1 });
    vi.stubGlobal('fetch', fetchMock);
    (await upgradePrompt()).mockImplementation(async () => { clerk.signIn({ features: ['smartagentsdr'] }); return false; });
    await mount();
    page.querySelector('tbody tr td').click();
    await flush();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(frame()?.src).toBe(URL1);
  });

  it('moves to the workspace without a reload when Clerk reports a sign-in by a buyer', async () => {
    const clerk = fakeClerk({ signedIn: false });
    window.Clerk = clerk;
    const fetchMock = respond(200, { url: URL1 });
    vi.stubGlobal('fetch', fetchMock);
    await mount();
    expect(fetchMock).not.toHaveBeenCalled();
    clerk.signIn({ features: ['smartagentsdr'] });
    clerk.emit();
    await flush();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(frame()?.src).toBe(URL1);
  });
});

describe('AgentSDRPage: buyers', () => {
  it('shows the preview while the sign-in is fetched and the pod wakes, then swaps in the workspace', async () => {
    window.Clerk = fakeClerk({ features: ['smartagentsdr'] });
    let answer;
    const fetchMock = vi.fn(() => new Promise((r) => { answer = r; }));
    vi.stubGlobal('fetch', fetchMock);
    await mount();
    // Asking the server: the preview, with a small "opening" line, and nothing in it opens the UpgradePrompt.
    expect(preview()).not.toBeNull();
    expect(status()).toBe('Opening your SmartAgentSDR workspace…');
    expect(fetchMock).toHaveBeenCalledWith('/.netlify/functions/smartagentsdr-session', { method: 'POST', headers: { Authorization: 'Bearer clerk-jwt' } });
    page.querySelector('tbody tr td').click();
    await flush();
    expect(await upgradePrompt()).not.toHaveBeenCalled();

    answer({ ok: true, status: 200, json: async () => ({ url: URL1 }) });
    await flush();
    // The frame is loading under the preview (the pod may be waking).
    expect(frame().src).toBe(URL1);
    expect(frame().title).toBe('SmartAgentSDR');
    expect(preview()).not.toBeNull();
    await loadFrame();
    expect(preview()).toBeNull();
    expect(frame().src).toBe(URL1);
  });

  it('lets a customer with legacy access straight in', async () => {
    window.Clerk = fakeClerk({ legacy: true });
    vi.stubGlobal('fetch', respond(200, { url: URL1 }));
    await mount();
    expect(frame()?.src).toBe(URL1);
  });

  it('waits for Clerk to load when it is not ready yet, then opens the workspace', async () => {
    const clerk = fakeClerk({ features: ['smartagentsdr'] });
    const { ensureClerkLoaded } = await import('../lib/clerkInit.js');
    ensureClerkLoaded.mockImplementationOnce(async () => { window.Clerk = clerk; return clerk; });
    const fetchMock = respond(200, { url: URL1 });
    vi.stubGlobal('fetch', fetchMock);
    await mount();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(frame()?.src).toBe(URL1);
  });

  it.each([
    ['email_not_verified', 403, 'Confirm your email address'],
    ['not_configured', 503, 'not set up on this site yet'],
    ['clerk_unavailable', 502, 'Could not open your SmartAgentSDR workspace.'],
  ])('keeps the preview with a small note and Retry when the server says %s', async (error, code, line) => {
    window.Clerk = fakeClerk({ features: ['smartagentsdr'] });
    vi.stubGlobal('fetch', respond(code, { error }));
    await mount();
    expect(preview()).not.toBeNull();
    expect(status()).toContain(line);
    expect(frame()).toBeNull();
    expect([...page.querySelectorAll('button')].some((b) => b.textContent === 'Retry' && !b.hidden)).toBe(true);
  });

  it('Retry asks the server again and opens the workspace', async () => {
    window.Clerk = fakeClerk({ features: ['smartagentsdr'] });
    const fetchMock = vi.fn()
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ url: URL1 }) });
    vi.stubGlobal('fetch', fetchMock);
    await mount();
    expect(status()).toBe('Could not open your SmartAgentSDR workspace.');
    [...page.querySelectorAll('button')].find((b) => b.textContent === 'Retry').click();
    await flush();
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(frame()?.src).toBe(URL1);
    expect(await upgradePrompt()).not.toHaveBeenCalled();
  });

  it('goes back to the locked preview when the buyer signs out', async () => {
    const clerk = fakeClerk({ features: ['smartagentsdr'] });
    window.Clerk = clerk;
    vi.stubGlobal('fetch', respond(200, { url: URL1 }));
    await mount();
    await loadFrame();
    expect(preview()).toBeNull();
    clerk.signOut();
    clerk.emit();
    await flush();
    expect(frame()).toBeNull();
    expect(status()).toBe('Preview — unlock SmartAgentSDR to use it');
  });

  it('never opens one buyer\'s workspace for another buyer who signed in while it was being fetched', async () => {
    const clerk = fakeClerk({ features: ['smartagentsdr'] });
    window.Clerk = clerk;
    const URL_A = `${POD}/api/auth/sso/exchange?token=for-a`;
    const URL_B = `${POD}/api/auth/sso/exchange?token=for-b`;
    let releaseA;
    const fetchMock = vi.fn()
      .mockImplementationOnce(() => new Promise((r) => { releaseA = () => r({ ok: true, status: 200, json: async () => ({ url: URL_A }) }); }))
      .mockImplementationOnce(async () => ({ ok: true, status: 200, json: async () => ({ url: URL_B }) }));
    vi.stubGlobal('fetch', fetchMock);
    await mount();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    // Buyer A signs out and buyer B signs in before A's answer arrives.
    clerk.signOut();
    clerk.emit();
    clerk.signIn({ features: ['smartagentsdr'] });
    clerk.user.id = 'user_2';
    clerk.emit();
    await flush();
    releaseA();
    await flush();
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(frame()?.src).toBe(URL_B);
    expect(page.innerHTML).not.toContain('for-a');
  });

  it('lets the frame use the microphone (voice rehearsal and calls)', async () => {
    window.Clerk = fakeClerk({ features: ['smartagentsdr'] });
    vi.stubGlobal('fetch', respond(200, { url: URL1 }));
    await mount();
    expect(frame().getAttribute('allow')).toContain('microphone');
  });

  it('ignores Clerk events that change nothing (token refreshes)', async () => {
    const clerk = fakeClerk({ features: ['smartagentsdr'] });
    window.Clerk = clerk;
    const fetchMock = respond(200, { url: URL1 });
    vi.stubGlobal('fetch', fetchMock);
    await mount();
    clerk.emit(); clerk.emit();
    await flush();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('stops listening to Clerk when the page closes', async () => {
    const clerk = fakeClerk({ signedIn: false });
    window.Clerk = clerk;
    vi.stubGlobal('fetch', vi.fn());
    await mount();
    expect(clerk.listeners.size).toBe(1);
    page.cleanup();
    expect(clerk.listeners.size).toBe(0);
  });

  describe('when the frame says its session ended', () => {
    const reauth = (f, origin = POD, source = f.contentWindow) => window.dispatchEvent(new window.MessageEvent('message', { data: { type: 'smartagentsdr:reauth' }, origin, source }));
    async function framed() {
      window.Clerk = fakeClerk({ features: ['smartagentsdr'] });
      const fetchMock = respond(200, { url: URL1 });
      vi.stubGlobal('fetch', fetchMock);
      await mount();
      await loadFrame();
      return { fetchMock, f: frame() };
    }

    it('requests a fresh sign-in, without covering the workspace', async () => {
      const { fetchMock, f } = await framed();
      reauth(f); await flush();
      expect(fetchMock).toHaveBeenCalledTimes(2);
      expect(preview()).toBeNull();
    });
    it('ignores a message from another origin or another window', async () => {
      const { fetchMock, f } = await framed();
      reauth(f, 'https://evil.test'); reauth(f, POD, window);
      await flush();
      expect(fetchMock).toHaveBeenCalledTimes(1);
    });
    it('gives up after 3 requests in a minute, so a broken setup cannot loop', async () => {
      const { fetchMock, f } = await framed();
      for (let i = 0; i < 4; i++) { reauth(f); await flush(); }
      expect(fetchMock.mock.calls.length).toBeLessThanOrEqual(4);
      expect(status()).toContain('did not accept the sign-in');
      expect(frame()).toBeNull();
    });
  });
});
