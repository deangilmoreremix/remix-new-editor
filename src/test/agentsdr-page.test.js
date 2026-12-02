// @vitest-environment jsdom
/**
 * The SmartAgentSDR page has no login: it asks netlify/functions/smartagentsdr-session.js for a signed URL and frames it. These tests fake
 * Clerk and the function (no network) and check each outcome the customer can see, plus the frame's "sign me in again" message.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

vi.mock('../lib/studioChrome.js', () => ({ mountStudioChrome: vi.fn() }));

const POD = 'https://agentsdr.smartvid.app';
const URL1 = `${POD}/api/auth/sso/exchange?token=abc`;
const flush = () => new Promise((r) => setTimeout(r, 0));
let page;

const clerk = (over = {}) => ({ user: { id: 'user_1' }, session: { getToken: vi.fn(async () => 'clerk-jwt') }, ...over });
const respond = (status, body) => vi.fn(async () => ({ ok: status === 200, status, json: async () => body }));
async function mount() {
  const { AgentSDRPage } = await import('../components/AgentSDRPage.js');
  page = AgentSDRPage();
  document.body.appendChild(page);
  await flush(); await flush();
  return page;
}
const text = () => page.textContent;

beforeEach(() => { document.body.innerHTML = ''; });
afterEach(() => { page?.cleanup?.(); delete window.Clerk; vi.unstubAllGlobals(); });

describe('AgentSDRPage', () => {
  it('asks the server with the Clerk token and frames the URL it returns', async () => {
    window.Clerk = clerk();
    const fetchMock = respond(200, { url: URL1 });
    vi.stubGlobal('fetch', fetchMock);
    await mount();
    expect(fetchMock).toHaveBeenCalledWith('/.netlify/functions/smartagentsdr-session', { method: 'POST', headers: { Authorization: 'Bearer clerk-jwt' } });
    const frame = page.querySelector('iframe');
    expect(frame.src).toBe(URL1);
    expect(frame.title).toBe('SmartAgentSDR');
  });

  it('never shows a sign-in form of its own', async () => {
    window.Clerk = clerk();
    vi.stubGlobal('fetch', respond(200, { url: URL1 }));
    await mount();
    expect(page.querySelector('input[type="password"], input[type="email"], form')).toBeNull();
  });

  it.each([
    ['not_entitled', 403, 'SmartAgentSDR is not in your plan'],
    ['email_not_verified', 403, 'Verify your email first'],
    ['not_configured', 503, 'SmartAgentSDR is not set up yet'],
  ])('shows a clear message when the server says %s, and no frame', async (error, status, title) => {
    window.Clerk = clerk();
    vi.stubGlobal('fetch', respond(status, { error }));
    await mount();
    expect(text()).toContain(title);
    expect(page.querySelector('iframe')).toBeNull();
    expect(page.querySelector('button')?.textContent).toBe('Try again');
  });

  it('asks to sign in to SmartVideo first when Clerk has no user, without calling the server', async () => {
    window.Clerk = { user: null, session: null };
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    await mount();
    expect(text()).toContain('Sign in to use SmartAgentSDR');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('shows a generic error with Try again when the request fails', async () => {
    window.Clerk = clerk();
    vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('offline'); }));
    await mount();
    expect(text()).toContain('Could not open SmartAgentSDR');
  });

  it('Try again asks the server again (for example after buying it)', async () => {
    window.Clerk = clerk();
    const fetchMock = vi.fn()
      .mockResolvedValueOnce({ ok: false, status: 403, json: async () => ({ error: 'not_entitled' }) })
      .mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ url: URL1 }) });
    vi.stubGlobal('fetch', fetchMock);
    await mount();
    page.querySelector('button').click();
    await flush(); await flush();
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(page.querySelector('iframe')?.src).toBe(URL1);
  });

  describe('when the frame says its session ended', () => {
    const reauth = (frame, origin = POD, source = frame.contentWindow) => window.dispatchEvent(new window.MessageEvent('message', { data: { type: 'smartagentsdr:reauth' }, origin, source }));
    async function framed() {
      window.Clerk = clerk();
      const fetchMock = vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ url: URL1 }) }));
      vi.stubGlobal('fetch', fetchMock);
      await mount();
      return { fetchMock, frame: page.querySelector('iframe') };
    }

    it('requests a fresh sign-in', async () => {
      const { fetchMock, frame } = await framed();
      reauth(frame); await flush(); await flush();
      expect(fetchMock).toHaveBeenCalledTimes(2);
    });
    it('ignores a message from another origin or another window', async () => {
      const { fetchMock, frame } = await framed();
      reauth(frame, 'https://evil.test'); reauth(frame, POD, window);
      await flush();
      expect(fetchMock).toHaveBeenCalledTimes(1);
    });
    it('gives up after 3 requests in a minute, so a broken setup cannot loop', async () => {
      const { fetchMock, frame } = await framed();
      for (let i = 0; i < 4; i++) { reauth(frame); await flush(); await flush(); }
      expect(fetchMock.mock.calls.length).toBeLessThanOrEqual(4);
      expect(text()).toContain('Could not keep you signed in');
    });
  });
});
