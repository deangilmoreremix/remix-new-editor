import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const getSupabaseAccessToken = vi.fn();
const openVidbeeSession = vi.fn();
const hasPaidAccess = vi.fn(() => false);
const upgradePrompt = vi.fn();

vi.mock('../../lib/studioChrome.js', () => ({ mountStudioChrome: () => {} }));
vi.mock('../../lib/mediaDownloadClient.js', () => ({ mediaDownload: { isEnabled: async () => false } }));
vi.mock('../../lib/contentLibrary.js', () => ({ uploadToContentLibrary: () => {} }));
vi.mock('../../lib/vidbeeSession.js', () => ({ openVidbeeSession: (...a) => openVidbeeSession(...a) }));
vi.mock('../../lib/clerkEntitlements.js', () => ({ hasPaidAccess: (...a) => hasPaidAccess(...a) }));
vi.mock('../../lib/supabase.js', () => ({ getSupabaseAccessToken: (...a) => getSupabaseAccessToken(...a) }));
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
