import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const getSupabaseAccessToken = vi.fn();
const openVidbeeSession = vi.fn();
const mediaDownloadEnabled = vi.fn(async () => false);
const mediaDownloader = vi.fn();
const upgradePrompt = vi.fn();

vi.mock('../../lib/studioChrome.js', () => ({ mountStudioChrome: () => {} }));
vi.mock('../../lib/mediaDownloadClient.js', () => ({ mediaDownload: { isEnabled: (...a) => mediaDownloadEnabled(...a) } }));
vi.mock('../media-download/MediaDownloader.js', () => ({ MediaDownloader: (...a) => mediaDownloader(...a) }));
vi.mock('../../lib/contentLibrary.js', () => ({ uploadToContentLibrary: () => {} }));
vi.mock('../../lib/vidbeeSession.js', () => ({ openVidbeeSession: (...a) => openVidbeeSession(...a) }));
vi.mock('../../lib/supabase.js', () => ({ getSupabaseAccessToken: (...a) => getSupabaseAccessToken(...a) }));
// Must never be used again: SmartVidDownloader is free for signed-in users.
vi.mock('../UpgradePrompt.js', () => ({ default: (...a) => upgradePrompt(...a) }));

const settle = () => new Promise((r) => setTimeout(r, 20));

// A loaded Clerk with the given user (null = signed out) whose listeners the test can fire.
function fakeClerk(user) {
  const listeners = [];
  return {
    loaded: true,
    user,
    openSignIn: vi.fn(),
    addListener: (fn) => { listeners.push(fn); return () => listeners.splice(listeners.indexOf(fn), 1); },
    emit() { listeners.slice().forEach((fn) => fn({})); },
  };
}

const open = async () => {
  const { MediaHubPage } = await import('../MediaHubPage.js');
  return MediaHubPage();
};
const click = (page, action) => page.querySelector(`[data-vidbee-action="${action}"]`).click();
const statusText = (page) => page.querySelector('[data-vidbee-status]')?.textContent || '';
const statusButton = (page) => page.querySelector('[data-vidbee-status-action]');
const pageMode = (page) => page.querySelector('[data-vidbee-preview]')?.getAttribute('data-vidbee-mode');

describe('SmartVidDownloader access (free for signed-in users)', () => {
  let page;
  beforeEach(() => {
    getSupabaseAccessToken.mockReset();
    openVidbeeSession.mockReset();
    upgradePrompt.mockReset();
    mediaDownloadEnabled.mockReset();
    mediaDownloadEnabled.mockResolvedValue(false);
    mediaDownloader.mockReset();
    window.Clerk = fakeClerk({ id: 'user_1' });
  });
  afterEach(() => {
    page?.cleanup?.();
    page = null;
    delete window.Clerk;
  });

  it('shows the preview of the app at once, before anything has loaded', async () => {
    page = await open();
    const preview = page.querySelector('[data-vidbee-preview]');
    expect(preview).not.toBeNull();
    expect(preview.querySelector('input[aria-label="Video URL"]')).not.toBeNull();
    expect(preview.querySelector('[data-vidbee-action="download"]').textContent).toContain('Download');
    expect(preview.querySelector('[data-vidbee-action="quality"]')).not.toBeNull();
    expect(preview.textContent).toContain('No items found');
  });

  it('wakes nothing on page load: a signed-in user sees the preview with "Open downloader"', async () => {
    page = await open();
    await settle();
    expect(pageMode(page)).toBe('ready');
    expect(page.querySelector('[data-vidbee-locked]')).toBeNull();
    expect(statusButton(page).textContent).toBe('Open downloader');
    expect(statusText(page)).toContain('free');
    expect(openVidbeeSession).not.toHaveBeenCalled();
    expect(getSupabaseAccessToken).not.toHaveBeenCalled();
    // The OpenGrab flag lives on videoagent-backend: reading it on page load would wake that backend on every visit.
    expect(mediaDownloadEnabled).not.toHaveBeenCalled();
    expect(page.querySelector('iframe')).toBeNull();
  });

  it('opens the downloader for any signed-in user on the "Open downloader" click, with no purchase check', async () => {
    getSupabaseAccessToken.mockResolvedValue('token');
    let wake;
    openVidbeeSession.mockImplementation(({ onWaiting }) => new Promise((r) => { onWaiting(); wake = r; }));
    page = await open();
    await settle();
    statusButton(page).click();
    await settle();
    expect(mediaDownloadEnabled).toHaveBeenCalledTimes(1);
    expect(openVidbeeSession).toHaveBeenCalledTimes(1);
    expect(openVidbeeSession.mock.calls[0][0].token).toBe('token');
    expect(statusText(page)).toContain('Starting SmartVidDownloader');
    wake();
    await settle();
    const frame = page.querySelector('iframe');
    expect(frame).not.toBeNull();
    expect(frame.src).toContain('/vidbee/?brand=remix');
    expect(page.querySelector('[data-vidbee-preview]')).toBeNull();
    expect(upgradePrompt).not.toHaveBeenCalled();
  });

  it('also opens it from a click on the preview\'s own controls', async () => {
    getSupabaseAccessToken.mockResolvedValue('token');
    openVidbeeSession.mockResolvedValue(undefined);
    page = await open();
    await settle();
    click(page, 'download');
    await settle();
    expect(page.querySelector('iframe')).not.toBeNull();
  });

  it('gives a visitor the preview with "Sign in to download, free", and every action opens Clerk sign-in', async () => {
    window.Clerk = fakeClerk(null);
    page = await open();
    await settle();
    expect(page.querySelector('[data-vidbee-locked="signin"]')).not.toBeNull();
    expect(statusButton(page).textContent).toBe('Sign in to download, free');
    statusButton(page).click();
    click(page, 'download');
    click(page, 'paste');
    await settle();
    expect(window.Clerk.openSignIn).toHaveBeenCalledTimes(3);
    expect(upgradePrompt).not.toHaveBeenCalled();
    expect(openVidbeeSession).not.toHaveBeenCalled();
    expect(getSupabaseAccessToken).not.toHaveBeenCalled();
    expect(mediaDownloadEnabled).not.toHaveBeenCalled();
    expect(page.querySelector('iframe')).toBeNull();
  });

  it('opens the downloader once a visitor who clicked "Sign in to download" has signed in', async () => {
    window.Clerk = fakeClerk(null);
    page = await open();
    await settle();
    statusButton(page).click();
    getSupabaseAccessToken.mockResolvedValue('token');
    openVidbeeSession.mockResolvedValue(undefined);
    window.Clerk.user = { id: 'user_1' };
    window.Clerk.emit();
    await settle();
    expect(page.querySelector('iframe')).not.toBeNull();
  });

  it('only offers "Open downloader" when someone signs in without having asked to download', async () => {
    window.Clerk = fakeClerk(null);
    page = await open();
    await settle();
    window.Clerk.user = { id: 'user_1' };
    window.Clerk.emit();
    await settle();
    expect(pageMode(page)).toBe('ready');
    expect(openVidbeeSession).not.toHaveBeenCalled();
  });

  it('shows the preview with Retry when the session fails, and Retry opens the app', async () => {
    getSupabaseAccessToken.mockResolvedValue('token');
    openVidbeeSession.mockRejectedValueOnce(new Error('SmartVidDownloader is taking too long to start.')).mockResolvedValueOnce(undefined);
    page = await open();
    await settle();
    statusButton(page).click();
    await settle();
    expect(page.querySelector('[data-vidbee-preview]')).not.toBeNull();
    expect(page.querySelector('[data-vidbee-status]').getAttribute('data-tone')).toBe('error');
    expect(statusText(page)).toContain('taking too long');
    statusButton(page).click();
    await settle();
    expect(page.querySelector('iframe')).not.toBeNull();
  });

  it('shows Retry, not a purchase prompt, when the gate refuses (403 is a plain error now)', async () => {
    getSupabaseAccessToken.mockResolvedValue('token');
    openVidbeeSession.mockRejectedValue(Object.assign(new Error('SmartVidDownloader is not available on this server right now.'), { upgrade: true }));
    page = await open();
    await settle();
    statusButton(page).click();
    await settle();
    expect(openVidbeeSession).toHaveBeenCalledTimes(1);
    expect(page.querySelector('[data-vidbee-status]').getAttribute('data-tone')).toBe('error');
    expect(page.querySelector('[data-vidbee-locked]')).toBeNull();
    expect(upgradePrompt).not.toHaveBeenCalled();
  });

  it('shows a signed-in user Retry, not the sign-in preview, when no token can be had', async () => {
    getSupabaseAccessToken.mockResolvedValueOnce(null).mockResolvedValue('token');
    openVidbeeSession.mockResolvedValue(undefined);
    page = await open();
    await settle();
    statusButton(page).click();
    await settle();
    expect(page.querySelector('[data-vidbee-locked]')).toBeNull();
    expect(page.querySelector('[data-vidbee-status]').getAttribute('data-tone')).toBe('error');
    expect(openVidbeeSession).not.toHaveBeenCalled();
    statusButton(page).click();
    await settle();
    expect(page.querySelector('iframe')).not.toBeNull();
  });

  it('goes back to the sign-in preview when the person signs out', async () => {
    getSupabaseAccessToken.mockResolvedValue('token');
    openVidbeeSession.mockResolvedValue(undefined);
    page = await open();
    await settle();
    statusButton(page).click();
    await settle();
    expect(page.querySelector('iframe')).not.toBeNull();
    window.Clerk.user = null;
    window.Clerk.emit();
    expect(page.querySelector('iframe')).toBeNull();
    expect(page.querySelector('[data-vidbee-locked="signin"]')).not.toBeNull();
  });

  it("never shows one account's session to the next account that signs in", async () => {
    window.Clerk = fakeClerk({ id: 'user_a' });
    getSupabaseAccessToken.mockImplementation(async () => `token-${window.Clerk.user?.id}`);
    const pending = [];
    openVidbeeSession.mockImplementation(() => new Promise((r) => { pending.push(r); }));
    page = await open();
    await settle();
    statusButton(page).click();
    await settle();
    expect(openVidbeeSession.mock.calls[0][0].token).toBe('token-user_a');
    window.Clerk.user = { id: 'user_b' };
    window.Clerk.emit();
    pending[0]();
    await settle();
    // user_a's session is dropped; user_b gets the preview and opens their own.
    expect(page.querySelector('iframe')).toBeNull();
    expect(pageMode(page)).toBe('ready');
    statusButton(page).click();
    await settle();
    expect(openVidbeeSession).toHaveBeenCalledTimes(2);
    expect(openVidbeeSession.mock.calls[1][0].token).toBe('token-user_b');
    pending[1]();
    await settle();
    expect(page.querySelector('iframe')).not.toBeNull();
  });

  it("opens the next account's session when it clicks while the previous account's request is still running", async () => {
    window.Clerk = fakeClerk({ id: 'user_a' });
    getSupabaseAccessToken.mockImplementation(async () => `token-${window.Clerk.user?.id}`);
    const pending = [];
    openVidbeeSession.mockImplementation(() => new Promise((r) => { pending.push(r); }));
    page = await open();
    await settle();
    statusButton(page).click();
    await settle();
    expect(openVidbeeSession.mock.calls[0][0].token).toBe('token-user_a');
    window.Clerk.user = { id: 'user_b' };
    window.Clerk.emit();
    expect(pageMode(page)).toBe('ready');
    statusButton(page).click(); // user_a's request has not settled yet
    expect(pageMode(page)).toBe('starting');
    await settle();
    expect(openVidbeeSession).toHaveBeenCalledTimes(1);
    pending[0]();
    await settle();
    // user_a's session is dropped and user_b's own request follows without a second click.
    expect(openVidbeeSession).toHaveBeenCalledTimes(2);
    expect(openVidbeeSession.mock.calls[1][0].token).toBe('token-user_b');
    pending[1]();
    await settle();
    expect(page.querySelector('iframe')).not.toBeNull();
  });

  it('takes an open app off the screen the moment the account changes, and keeps it on routine Clerk events', async () => {
    window.Clerk = fakeClerk({ id: 'user_a' });
    getSupabaseAccessToken.mockResolvedValue('token');
    openVidbeeSession.mockResolvedValue(undefined);
    page = await open();
    await settle();
    statusButton(page).click();
    await settle();
    const frameA = page.querySelector('iframe');
    expect(frameA).not.toBeNull();
    window.Clerk.emit(); // a token refresh: same account
    expect(page.querySelector('iframe')).toBe(frameA);
    window.Clerk.user = { id: 'user_b' };
    window.Clerk.emit();
    expect(page.querySelector('iframe')).toBeNull();
    expect(page.querySelector('[data-vidbee-preview]')).not.toBeNull();
    await settle();
    expect(openVidbeeSession).toHaveBeenCalledTimes(1);
  });

  it('cancels a session request that is still retrying when the page closes', async () => {
    getSupabaseAccessToken.mockResolvedValue('token');
    openVidbeeSession.mockReturnValue(new Promise(() => {}));
    page = await open();
    await settle();
    statusButton(page).click();
    await settle();
    const { signal } = openVidbeeSession.mock.calls[0][0];
    expect(signal.aborted).toBe(false);
    page.cleanup();
    expect(signal.aborted).toBe(true);
  });

  it('mounts one OpenGrab panel on the click when that downloader is switched on, and cleans it up', async () => {
    mediaDownloadEnabled.mockResolvedValue(true);
    const mounted = Object.assign(document.createElement('div'), { cleanup: vi.fn() });
    mediaDownloader.mockReturnValue(mounted);
    page = await open();
    await settle();
    expect(mediaDownloadEnabled).not.toHaveBeenCalled();
    statusButton(page).click();
    await settle();
    expect(page.contains(mounted)).toBe(true);
    window.Clerk.emit();
    await settle();
    expect(mediaDownloader).toHaveBeenCalledTimes(1);
    page.cleanup();
    expect(mounted.cleanup).toHaveBeenCalledTimes(1);
  });

  it('closes the OpenGrab panel when the account changes or signs out, so nobody sees another account\'s downloads', async () => {
    mediaDownloadEnabled.mockResolvedValue(true);
    const first = Object.assign(document.createElement('div'), { cleanup: vi.fn() });
    const second = Object.assign(document.createElement('div'), { cleanup: vi.fn() });
    mediaDownloader.mockReturnValueOnce(first).mockReturnValueOnce(second);
    page = await open();
    await settle();
    statusButton(page).click();
    await settle();
    expect(page.contains(first)).toBe(true);
    window.Clerk.user = { id: 'user_2' };
    window.Clerk.emit();
    await settle();
    expect(first.cleanup).toHaveBeenCalledTimes(1);
    expect(page.contains(first)).toBe(false);
    statusButton(page).click();
    await settle();
    expect(page.contains(second)).toBe(true);
    window.Clerk.user = null;
    window.Clerk.emit();
    await settle();
    expect(second.cleanup).toHaveBeenCalledTimes(1);
    expect(page.contains(second)).toBe(false);
    expect(page.querySelector('[data-vidbee-locked]')).not.toBeNull();
  });
});

describe('whenClerkReady', () => {
  it('returns Clerk once it has loaded, or null after the wait', async () => {
    const { whenClerkReady } = await import('../MediaHubPage.js');
    let clerk = null;
    const sleep = async () => { clerk = { loaded: true }; };
    expect(await whenClerkReady({ getClerk: () => clerk, sleep })).toEqual({ loaded: true });
    expect(await whenClerkReady({ getClerk: () => null, maxMs: 0, sleep: async () => {} })).toBeNull();
  });
});
