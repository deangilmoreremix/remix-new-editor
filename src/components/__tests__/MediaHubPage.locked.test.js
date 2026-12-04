import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const getSupabaseAccessToken = vi.fn();
const openVidbeeSession = vi.fn();
const hasPaidAccess = vi.fn(() => false);
const upgradePrompt = vi.fn();
const getPaidCheckFailed = vi.fn(() => false);
const mediaDownloadEnabled = vi.fn(async () => false);
const mediaDownloader = vi.fn();

vi.mock('../../lib/studioChrome.js', () => ({ mountStudioChrome: () => {} }));
vi.mock('../../lib/mediaDownloadClient.js', () => ({ mediaDownload: { isEnabled: (...a) => mediaDownloadEnabled(...a) } }));
vi.mock('../media-download/MediaDownloader.js', () => ({ MediaDownloader: (...a) => mediaDownloader(...a) }));
vi.mock('../../lib/contentLibrary.js', () => ({ uploadToContentLibrary: () => {} }));
vi.mock('../../lib/vidbeeSession.js', () => ({ openVidbeeSession: (...a) => openVidbeeSession(...a) }));
vi.mock('../../lib/clerkEntitlements.js', () => ({ hasPaidAccess: (...a) => hasPaidAccess(...a) }));
vi.mock('../../lib/supabase.js', () => ({
  getSupabaseAccessToken: (...a) => getSupabaseAccessToken(...a),
  getPaidCheckFailed: (...a) => getPaidCheckFailed(...a),
}));
vi.mock('../UpgradePrompt.js', () => ({ default: (...a) => upgradePrompt(...a) }));

const upgradeError = () => Object.assign(new Error('SmartVidDownloader is part of SmartVideo full access.'), { upgrade: true });
const settle = () => new Promise((r) => setTimeout(r, 20));

// A loaded Clerk with the given user (null = signed out) whose listeners the test can fire.
function fakeClerk(user) {
  const listeners = [];
  return {
    loaded: true,
    user,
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

describe('SmartVidDownloader access', () => {
  let page;
  beforeEach(() => {
    getSupabaseAccessToken.mockReset();
    openVidbeeSession.mockReset();
    upgradePrompt.mockReset();
    hasPaidAccess.mockReset();
    hasPaidAccess.mockReturnValue(false);
    getPaidCheckFailed.mockReset();
    getPaidCheckFailed.mockReturnValue(false);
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
    getSupabaseAccessToken.mockReturnValue(new Promise(() => {}));
    page = await open();
    const preview = page.querySelector('[data-vidbee-preview]');
    expect(preview).not.toBeNull();
    expect(preview.querySelector('input[aria-label="Video URL"]')).not.toBeNull();
    expect(preview.querySelector('[data-vidbee-action="download"]').textContent).toContain('Download');
    expect(preview.querySelector('[data-vidbee-action="quality"]')).not.toBeNull();
    expect(preview.textContent).toContain('No items found');
  });

  it('gives a visitor the preview, and every action opens the upgrade screen', async () => {
    window.Clerk = fakeClerk(null);
    upgradePrompt.mockResolvedValue(false);
    page = await open();
    await settle();
    expect(page.querySelector('[data-vidbee-locked="signin"]')).not.toBeNull();
    expect(page.querySelector('iframe')).toBeNull();
    expect(openVidbeeSession).not.toHaveBeenCalled();
    expect(statusText(page)).toContain('Preview');
    click(page, 'download');
    await settle();
    click(page, 'paste');
    await settle();
    expect(upgradePrompt).toHaveBeenCalledTimes(2);
    expect(upgradePrompt.mock.calls[0][0]).toEqual({ feature: 'SmartVidDownloader' });
  });

  it('opens the real app for a buyer who unlocks from the preview', async () => {
    window.Clerk = fakeClerk(null);
    page = await open();
    await settle();
    upgradePrompt.mockImplementation(async () => { window.Clerk.user = { id: 'user_1' }; hasPaidAccess.mockReturnValue(true); return true; });
    getSupabaseAccessToken.mockResolvedValue('fresh-token');
    openVidbeeSession.mockResolvedValue(undefined);
    click(page, 'download');
    await settle();
    expect(getSupabaseAccessToken).toHaveBeenLastCalledWith({ forceRefresh: true });
    expect(page.querySelector('iframe')).not.toBeNull();
    expect(page.querySelector('[data-vidbee-preview]')).toBeNull();
  });

  it('takes a signed-in buyer straight into the app, with the preview only while it starts', async () => {
    hasPaidAccess.mockReturnValue(true);
    getSupabaseAccessToken.mockResolvedValue('token');
    let wake;
    openVidbeeSession.mockImplementation(({ onWaiting }) => new Promise((r) => { onWaiting(); wake = r; }));
    page = await open();
    await settle();
    expect(page.querySelector('[data-vidbee-preview]')).not.toBeNull();
    expect(page.querySelector('[data-vidbee-locked]')).toBeNull();
    expect(statusText(page)).toContain('Starting SmartVidDownloader');
    click(page, 'download');
    await settle();
    expect(upgradePrompt).not.toHaveBeenCalled();
    wake();
    await settle();
    const frame = page.querySelector('iframe');
    expect(frame).not.toBeNull();
    expect(frame.src).toContain('/vidbee/?brand=remix');
    expect(page.querySelector('[data-vidbee-preview]')).toBeNull();
  });

  it('shows a buyer the preview with Retry when the session fails, and Retry opens the app', async () => {
    hasPaidAccess.mockReturnValue(true);
    getSupabaseAccessToken.mockResolvedValue('token');
    openVidbeeSession.mockRejectedValueOnce(new Error('SmartVidDownloader is taking too long to start.')).mockResolvedValueOnce(undefined);
    page = await open();
    await settle();
    expect(page.querySelector('[data-vidbee-preview]')).not.toBeNull();
    expect(page.querySelector('[data-vidbee-status]').getAttribute('data-tone')).toBe('error');
    expect(statusText(page)).toContain('taking too long');
    expect(upgradePrompt).not.toHaveBeenCalled();
    page.querySelector('[data-vidbee-status-action]').click();
    await settle();
    expect(page.querySelector('iframe')).not.toBeNull();
  });

  it('moves from the preview to the app when the person signs in and has bought, without a reload', async () => {
    window.Clerk = fakeClerk(null);
    page = await open();
    await settle();
    expect(page.querySelector('[data-vidbee-locked="signin"]')).not.toBeNull();
    getSupabaseAccessToken.mockResolvedValue('token');
    openVidbeeSession.mockResolvedValue(undefined);
    hasPaidAccess.mockReturnValue(true);
    window.Clerk.user = { id: 'user_1' };
    window.Clerk.emit();
    await settle();
    expect(getSupabaseAccessToken).toHaveBeenCalledWith({ forceRefresh: true });
    expect(page.querySelector('iframe')).not.toBeNull();
  });

  it('goes back to the locked preview when the person signs out', async () => {
    hasPaidAccess.mockReturnValue(true);
    getSupabaseAccessToken.mockResolvedValue('token');
    openVidbeeSession.mockResolvedValue(undefined);
    page = await open();
    await settle();
    expect(page.querySelector('iframe')).not.toBeNull();
    window.Clerk.user = null;
    window.Clerk.emit();
    expect(page.querySelector('iframe')).toBeNull();
    expect(page.querySelector('[data-vidbee-locked="signin"]')).not.toBeNull();
  });

  it('asks for a fresh token once before telling a buyer with an old token to buy', async () => {
    getSupabaseAccessToken.mockResolvedValueOnce('old-token').mockResolvedValueOnce('fresh-token');
    openVidbeeSession.mockRejectedValueOnce(upgradeError()).mockResolvedValueOnce(undefined);
    page = await open();
    await settle();
    expect(getSupabaseAccessToken.mock.calls[1][0]).toEqual({ forceRefresh: true });
    expect(openVidbeeSession.mock.calls[1][0].token).toBe('fresh-token');
    expect(page.querySelector('iframe')).not.toBeNull();
    expect(page.querySelector('[data-vidbee-locked]')).toBeNull();
  });

  it('shows the locked preview when a fresh token is still not paid', async () => {
    getSupabaseAccessToken.mockResolvedValue('token');
    openVidbeeSession.mockRejectedValue(upgradeError());
    page = await open();
    await settle();
    expect(openVidbeeSession).toHaveBeenCalledTimes(2);
    expect(page.querySelector('[data-vidbee-locked="upgrade"]')).not.toBeNull();
    expect(page.querySelector('[data-vidbee-preview]')).not.toBeNull();
    expect(statusText(page)).toContain('Preview — unlock SmartVidDownloader to download');
  });

  it('shows a signed-in buyer Retry, not the sign-in preview, when no token can be had', async () => {
    hasPaidAccess.mockReturnValue(true);
    getSupabaseAccessToken.mockResolvedValueOnce(null).mockResolvedValue('token');
    openVidbeeSession.mockResolvedValue(undefined);
    page = await open();
    await settle();
    expect(page.querySelector('[data-vidbee-locked]')).toBeNull();
    expect(page.querySelector('[data-vidbee-status]').getAttribute('data-tone')).toBe('error');
    expect(openVidbeeSession).not.toHaveBeenCalled();
    page.querySelector('[data-vidbee-status-action]').click();
    await settle();
    expect(page.querySelector('iframe')).not.toBeNull();
  });

  it('shows Retry, not the purchase prompt, when the purchase could not be checked', async () => {
    hasPaidAccess.mockReturnValue(true);
    getSupabaseAccessToken.mockResolvedValue('token');
    getPaidCheckFailed.mockReturnValue(true);
    openVidbeeSession.mockRejectedValue(upgradeError());
    page = await open();
    await settle();
    expect(page.querySelector('[data-vidbee-locked]')).toBeNull();
    expect(page.querySelector('[data-vidbee-status]').getAttribute('data-tone')).toBe('error');
    expect(statusText(page)).toContain('could not confirm your purchase');
    expect(upgradePrompt).not.toHaveBeenCalled();
  });

  it("never shows one account's session to the next account that signs in", async () => {
    hasPaidAccess.mockReturnValue(true);
    window.Clerk = fakeClerk({ id: 'user_a' });
    getSupabaseAccessToken.mockImplementation(async () => `token-${window.Clerk.user?.id}`);
    const pending = [];
    openVidbeeSession.mockImplementation(() => new Promise((r) => { pending.push(r); }));
    page = await open();
    await settle();
    expect(openVidbeeSession.mock.calls[0][0].token).toBe('token-user_a');
    window.Clerk.user = { id: 'user_b' };
    window.Clerk.emit();
    pending[0]();
    await settle();
    expect(page.querySelector('iframe')).toBeNull();
    expect(openVidbeeSession).toHaveBeenCalledTimes(2);
    expect(openVidbeeSession.mock.calls[1][0].token).toBe('token-user_b');
    pending[1]();
    await settle();
    expect(page.querySelector('iframe')).not.toBeNull();
  });

  it("takes an open app off the screen the moment the account changes, and keeps it when the same account buys", async () => {
    hasPaidAccess.mockReturnValue(true);
    window.Clerk = fakeClerk({ id: 'user_a' });
    getSupabaseAccessToken.mockImplementation(async () => `token-${window.Clerk.user?.id}`);
    const pending = [];
    openVidbeeSession.mockImplementation(() => new Promise((r) => { pending.push(r); }));
    page = await open();
    await settle();
    pending[0]();
    await settle();
    const frameA = page.querySelector('iframe');
    expect(frameA).not.toBeNull();
    // The same account's access changing again keeps its app open.
    hasPaidAccess.mockReturnValue(false);
    window.Clerk.emit();
    hasPaidAccess.mockReturnValue(true);
    window.Clerk.emit();
    expect(page.querySelector('iframe')).toBe(frameA);
    await settle();
    pending.splice(0).forEach((r) => r());
    await settle();
    // Another account: user_a's app is gone at once, before user_b's session has even started.
    window.Clerk.user = { id: 'user_b' };
    window.Clerk.emit();
    expect(page.querySelector('iframe')).toBeNull();
    expect(page.querySelector('[data-vidbee-preview]')).not.toBeNull();
    await settle();
    pending.splice(0).forEach((r) => r());
    await settle();
    expect(page.querySelector('iframe')).not.toBeNull();
  });

  it('cancels a session request that is still retrying when the page closes', async () => {
    hasPaidAccess.mockReturnValue(true);
    getSupabaseAccessToken.mockResolvedValue('token');
    openVidbeeSession.mockReturnValue(new Promise(() => {}));
    page = await open();
    await settle();
    const { signal } = openVidbeeSession.mock.calls[0][0];
    expect(signal.aborted).toBe(false);
    page.cleanup();
    expect(signal.aborted).toBe(true);
  });

  it('keeps one OpenGrab panel when access changes, and cleans up that panel', async () => {
    mediaDownloadEnabled.mockResolvedValue(true);
    const mounted = Object.assign(document.createElement('div'), { cleanup: vi.fn() });
    mediaDownloader.mockReturnValue(mounted);
    page = await open();
    await settle();
    expect(page.contains(mounted)).toBe(true);
    hasPaidAccess.mockReturnValue(true);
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
    expect(page.contains(first)).toBe(true);
    window.Clerk.user = { id: 'user_2' };
    window.Clerk.emit();
    await settle();
    expect(first.cleanup).toHaveBeenCalledTimes(1);
    expect(page.contains(first)).toBe(false);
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
