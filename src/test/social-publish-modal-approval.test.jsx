// The opt-in "approve and publish" path of the Social Publish modal (components/modals/SocialPublishModal.jsx), behind the
// postmill_approval_flow flag. Flag OFF (default) is the existing path, untouched; flag ON shows the exact post and publishes only
// after a (server-signed) approval, through the Postmill host. The server, MuAPI and Clerk are fakes here: nothing is live.

import React from 'react';
import { describe, test, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor, fireEvent, cleanup } from '@testing-library/react';

const h = vi.hoisted(() => ({
  publishAndPoll: vi.fn(),
  setYoutubeThumbnail: vi.fn(),
  publishApproved: vi.fn(),
  approvePublish: vi.fn(),
  accounts: [{ id: 42, platform_name: 'youtube', account_name: 'My Channel' }],
}));

vi.mock('../lib/supabase.js', () => ({
  supabase: {}, primeSupabaseIdentity: vi.fn(), getClerkSessionToken: vi.fn(), getSupabaseAnonKey: vi.fn(), getSupabaseUrl: vi.fn(),
}));
vi.mock('../lib/routeUrl.js', async () => ({ ...(await vi.importActual('../lib/routeUrl.js')), goTo: vi.fn() }));
vi.mock('../lib/scheduledMedia.js', () => ({ prepareScheduledMedia: vi.fn() }));
vi.mock('../lib/apiKeyManager.js', () => ({ apiKeyManager: { getMuapiKey: vi.fn(() => 'mu_key') } }));
vi.mock('../../lib/socialPublishing', () => ({
  default: { listAccounts: vi.fn(async () => h.accounts), publishAndPoll: h.publishAndPoll, setYoutubeThumbnail: h.setYoutubeThumbnail },
  SOCIAL_PLATFORMS: [{ id: 'youtube', label: 'YouTube', mediaKinds: ['video'], color: '#f00', note: '' }],
  YOUTUBE_CATEGORIES: [{ id: '22', label: 'People & Blogs' }],
  getExternalUserId: () => 'user_1',
  extractYoutubeVideoId: () => null,
}));
vi.mock('../../lib/socialSchedule', async () => ({ ...(await import('../lib/socialSchedule.js')), createScheduledPost: vi.fn() }));
vi.mock('../../lib/socialPostEnhancer', () => ({ enhanceSocialPostText: vi.fn(), TONALITIES: [] }));
vi.mock('../../lib/config/openaiConfig.js', () => ({ default: { getResponsesModel: () => 'gpt-test' } }));
vi.mock('../../lib/socialPublisherThumbnail', () => ({ seedThumbnailFieldsFromSocialCopy: () => ({}) }));
vi.mock('../../src/components/modals/TemplateThumbnailModal', () => ({ default: class {}, mountThumbnailModal: () => {} }));

// The Postmill host: a fake server-side approval client and a fake MuAPI publish service. Nothing real is called.
vi.mock('../lib/postmill/postmillHost', async () => {
  const { buildPublishContent } = await import('../../services/postmill/host-core/src/content');
  return {
    APPROVALS_ENDPOINT: '/fake',
    clerkToken: async () => 'tok',
    currentClerkUserId: () => 'user_1',
    createApprovalClient: () => ({
      approvePublish: async (content, extra) => {
        h.approvePublish(content, extra);
        const built = buildPublishContent(content, 'user_1');
        return { ok: true, summary: built.summary, approval: { postId: content.postId, platforms: ['youtube'], contentHash: built.contentHash, approvedBy: 'user_1', approvedAt: 'a', expiresAt: 'b', action: 'publish_now', signature: 'sig' } };
      },
    }),
    createPostmillHost: () => ({ publishApproved: h.publishApproved }),
  };
});

// eslint-disable-next-line no-restricted-imports -- this test exercises the publish modal itself
import SocialPublishModal from '../../components/modals/SocialPublishModal.jsx';

const baseOptions = { mediaUrl: 'https://cdn.example.com/video.mp4', mediaType: 'video', title: 'My video', description: 'About it' };

async function pickAccount() {
  fireEvent.click(await screen.findByRole('tab', { name: /platform/i }));
  const account = (await screen.findAllByRole('radio')).find((r) => r.getAttribute('name') === 'account');
  fireEvent.click(account);
}

beforeEach(() => {
  cleanup();
  vi.clearAllMocks();
  window.localStorage.removeItem('postmill_approval_flow');
  h.accounts = [{ id: 42, platform_name: 'youtube', account_name: 'My Channel' }];
  h.publishAndPoll.mockResolvedValue({ status: 'completed', output: { url: 'https://youtube.com/watch?v=abc' } });
  h.publishApproved.mockResolvedValue({ results: [{ platform: 'youtube', status: 'published', url: 'https://youtube.com/watch?v=xyz', attempted: true }] });
});
afterEach(() => window.localStorage.removeItem('postmill_approval_flow'));

describe('Social Publish modal: approval flow behind a flag', () => {
  test('flag OFF (default): the existing publish path runs and no dialog appears', async () => {
    render(<SocialPublishModal options={baseOptions} handleClose={() => {}} />);
    await pickAccount();
    fireEvent.click(await screen.findByRole('button', { name: /publish \(/i }));
    await waitFor(() => expect(h.publishAndPoll).toHaveBeenCalledTimes(1));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(h.publishApproved).not.toHaveBeenCalled();
  });

  test('flag ON: Publish shows "Publish now to YouTube" with the exact media; nothing is sent until it is pressed; Cancel sends nothing', async () => {
    window.localStorage.setItem('postmill_approval_flow', '1');
    render(<SocialPublishModal options={baseOptions} handleClose={() => {}} />);
    await pickAccount();
    fireEvent.click(await screen.findByRole('button', { name: /publish \(/i }));
    const dialog = await screen.findByRole('dialog');
    expect(dialog.textContent).toContain('https://cdn.example.com/video.mp4');
    expect(dialog.textContent).toContain('My Channel');
    expect(dialog.textContent).toContain('Fingerprint');
    expect(screen.getByRole('button', { name: 'Publish now to YouTube' })).toBeTruthy();
    expect(h.publishAndPoll).not.toHaveBeenCalled();
    expect(h.approvePublish).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(h.approvePublish).not.toHaveBeenCalled();
    expect(h.publishApproved).not.toHaveBeenCalled();
    expect(h.publishAndPoll).not.toHaveBeenCalled();
  });

  test('flag ON: approving publishes once through the approved path (trigger, content and approval), never the old one', async () => {
    window.localStorage.setItem('postmill_approval_flow', '1');
    const onPublished = vi.fn();
    render(<SocialPublishModal options={{ ...baseOptions, onPublished }} handleClose={() => {}} />);
    await pickAccount();
    fireEvent.click(await screen.findByRole('button', { name: /publish \(/i }));
    fireEvent.click(await screen.findByRole('button', { name: 'Publish now to YouTube' }));
    await waitFor(() => expect(h.publishApproved).toHaveBeenCalledTimes(1));
    const [content, approval] = h.publishApproved.mock.calls[0];
    expect(content).toMatchObject({ tenantId: 'user_1', asset: { type: 'video', url: baseOptions.mediaUrl } });
    expect(content.destinations).toMatchObject([{ platform: 'youtube', accountId: '42', enabled: true }]);
    expect(approval).toMatchObject({ approvedBy: 'user_1', action: 'publish_now', signature: 'sig' });
    // the server was asked about the same hash the dialog showed
    expect(h.approvePublish.mock.calls[0][1].contentHash).toBe(approval.contentHash);
    expect(h.publishAndPoll).not.toHaveBeenCalled();
    await waitFor(() => expect(onPublished).toHaveBeenCalledWith(expect.objectContaining({ platform: 'youtube', url: 'https://youtube.com/watch?v=xyz' })));
  });

  test('flag ON: an uncertain result is shown as a warning and never as success', async () => {
    window.localStorage.setItem('postmill_approval_flow', '1');
    h.publishApproved.mockResolvedValue({ results: [{ platform: 'youtube', status: 'uncertain', attempted: true }] });
    render(<SocialPublishModal options={baseOptions} handleClose={() => {}} />);
    await pickAccount();
    fireEvent.click(await screen.findByRole('button', { name: /publish \(/i }));
    fireEvent.click(await screen.findByRole('button', { name: 'Publish now to YouTube' }));
    expect(await screen.findByText(/could not confirm it/i)).toBeTruthy();
  });
});
