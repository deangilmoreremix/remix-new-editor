import { beforeEach, describe, expect, it, vi } from 'vitest';

const getSupabaseAccessToken = vi.fn();
const openVidbeeSession = vi.fn();

vi.mock('../../lib/studioChrome.js', () => ({ mountStudioChrome: () => {} }));
vi.mock('../../lib/mediaDownloadClient.js', () => ({ mediaDownload: { isEnabled: async () => false } }));
vi.mock('../../lib/contentLibrary.js', () => ({ uploadToContentLibrary: () => {} }));
vi.mock('../../lib/vidbeeSession.js', () => ({ openVidbeeSession: (...a) => openVidbeeSession(...a) }));
vi.mock('../../lib/clerkEntitlements.js', () => ({ hasPaidAccess: () => false }));
vi.mock('../../lib/supabase.js', () => ({ getSupabaseAccessToken: (...a) => getSupabaseAccessToken(...a) }));

const upgradeError = () => Object.assign(new Error('SmartVidDownloader is part of SmartVideo full access.'), { upgrade: true });
const settle = () => new Promise((r) => setTimeout(r, 20));

describe('SmartVidDownloader access', () => {
  beforeEach(() => {
    getSupabaseAccessToken.mockReset();
    openVidbeeSession.mockReset();
  });

  it('asks for a fresh token once before telling a buyer with an old token to buy', async () => {
    getSupabaseAccessToken.mockResolvedValueOnce('old-token').mockResolvedValueOnce('fresh-token');
    openVidbeeSession.mockRejectedValueOnce(upgradeError()).mockResolvedValueOnce(undefined);
    const { MediaHubPage } = await import('../MediaHubPage.js');
    const page = MediaHubPage();
    await settle();
    expect(getSupabaseAccessToken.mock.calls[1][0]).toEqual({ forceRefresh: true });
    expect(openVidbeeSession.mock.calls[1][0].token).toBe('fresh-token');
    expect(page.querySelector('iframe')).not.toBeNull();
    expect(page.querySelector('[data-vidbee-locked]')).toBeNull();
    page.cleanup?.();
  });

  it('shows the unlock note when a fresh token is still not paid', async () => {
    getSupabaseAccessToken.mockResolvedValue('token');
    openVidbeeSession.mockRejectedValue(upgradeError());
    const { MediaHubPage } = await import('../MediaHubPage.js');
    const page = MediaHubPage();
    await settle();
    expect(openVidbeeSession).toHaveBeenCalledTimes(2);
    expect(page.querySelector('[data-vidbee-locked="upgrade"]')).not.toBeNull();
    page.cleanup?.();
  });
});
