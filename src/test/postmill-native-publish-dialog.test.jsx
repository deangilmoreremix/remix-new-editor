// PostmillApprovalDialog kind="native-publish" (PUB-02, Bluesky): the explicit human step in front of the Postmill server's Publish Now.
// The approval client is a fake that answers like host-core; no network, no Clerk, no Bluesky.
import React from 'react';
import { describe, test, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, fireEvent, cleanup } from '@testing-library/react';
import PostmillApprovalDialog from '../../components/modals/PostmillApprovalDialog.jsx';
import { buildNativePublishContent } from '../../services/postmill/muapi/src/publish/nativeContent';

const USER = 'user_alice';
const raw = (over = {}) => ({ provider: 'bluesky', organizationId: 'org_1', integrationId: 'int_1', postId: 'post_1', content: '<p>Hello Bluesky</p>', media: [{ path: 'https://cdn.example.com/a.jpg', alt: 'a' }], settings: '{"__type":"bluesky"}', ...over });
const DISPLAY = { accountName: 'Alice', accountHandle: 'alice.bsky.social' };
const serverPreview = (over = {}) => { const b = buildNativePublishContent(raw(over), USER, DISPLAY); if (!b.ok) throw new Error('bad'); return { content: b.content, hash: b.contentHash }; };

function client(over = {}) {
  return {
    approveNativePublish: vi.fn(async (content, extra) => {
      const b = buildNativePublishContent(content, USER, extra.display || {});
      return { ok: true, approval: { postId: b.content.postId, contentHash: b.contentHash, approvedBy: USER, action: 'publish_now_native', signature: 'sig' }, summary: b.summary };
    }),
    ...over,
  };
}
beforeEach(() => cleanup());

describe('PostmillApprovalDialog (native-publish)', () => {
  test('shows what will be posted and approves only on the button press, sending the fingerprint the page computed', async () => {
    const { content, hash } = serverPreview();
    const c = client();
    const onApproved = vi.fn();
    render(<PostmillApprovalDialog open kind="native-publish" userId={USER} content={content} expectedHash={hash} display={DISPLAY} client={c} onCancel={() => {}} onApproved={onApproved} />);
    expect(screen.getByText('Publish now to Bluesky?')).toBeTruthy();
    expect(screen.getByText(/Hello Bluesky/)).toBeTruthy();
    expect(screen.getByText(/alice\.bsky\.social/)).toBeTruthy();
    expect(screen.getByText(/Adding a post to the calendar never publishes it/)).toBeTruthy();
    expect(c.approveNativePublish).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Publish now to Bluesky' }));
    await waitFor(() => expect(onApproved).toHaveBeenCalledTimes(1));
    expect(c.approveNativePublish).toHaveBeenCalledTimes(1);
    expect(c.approveNativePublish.mock.calls[0][1]).toMatchObject({ contentHash: hash });
    expect(onApproved.mock.calls[0][0].approval).toMatchObject({ postId: 'post_1', contentHash: hash, approvedBy: USER, action: 'publish_now_native' });
  });

  test('cancel approves nothing', async () => {
    const { content, hash } = serverPreview();
    const c = client();
    const onCancel = vi.fn();
    const onApproved = vi.fn();
    render(<PostmillApprovalDialog open kind="native-publish" userId={USER} content={content} expectedHash={hash} client={c} onCancel={onCancel} onApproved={onApproved} />);
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onCancel).toHaveBeenCalled();
    expect(c.approveNativePublish).not.toHaveBeenCalled();
    expect(onApproved).not.toHaveBeenCalled();
  });

  test('offers no button when the page fingerprint differs from the server fingerprint (edited post or other person)', () => {
    const { content } = serverPreview();
    const c = client();
    render(<PostmillApprovalDialog open kind="native-publish" userId={USER} content={content} expectedHash={'0'.repeat(64)} client={c} onCancel={() => {}} onApproved={() => {}} />);
    expect(screen.getByRole('alert').textContent).toMatch(/no longer matches/);
    expect(screen.queryByRole('button', { name: /Publish now/ })).toBeNull();
  });

  test('a different signed-in person than the one the server built the content for gets no button', () => {
    const { content, hash } = serverPreview();
    render(<PostmillApprovalDialog open kind="native-publish" userId="user_mallory" content={content} expectedHash={hash} client={client()} onCancel={() => {}} onApproved={() => {}} />);
    expect(screen.queryByRole('button', { name: /Publish now/ })).toBeNull();
  });

  test('signed out: no button', () => {
    const { content, hash } = serverPreview();
    render(<PostmillApprovalDialog open kind="native-publish" userId={null} content={content} expectedHash={hash} client={client()} onCancel={() => {}} onApproved={() => {}} />);
    expect(screen.getByRole('alert').textContent).toMatch(/signed in/);
    expect(screen.queryByRole('button', { name: /Publish now/ })).toBeNull();
  });

  test('a scheduled or non-Bluesky content is refused before any button', () => {
    const { content } = serverPreview();
    render(<PostmillApprovalDialog open kind="native-publish" userId={USER} content={{ ...content, provider: 'mastodon' }} expectedHash={'a'.repeat(64)} client={client()} onCancel={() => {}} onApproved={() => {}} />);
    expect(screen.queryByRole('button', { name: /Publish now/ })).toBeNull();
    cleanup();
    render(<PostmillApprovalDialog open kind="native-publish" userId={USER} content={{ ...content, scheduledAt: '2030-01-01T00:00:00Z' }} expectedHash={'a'.repeat(64)} client={client()} onCancel={() => {}} onApproved={() => {}} />);
    expect(screen.queryByRole('button', { name: /Publish now/ })).toBeNull();
  });

  test('a server refusal is shown and nothing is approved', async () => {
    const { content, hash } = serverPreview();
    const c = client({ approveNativePublish: vi.fn(async () => { throw new Error('The post you were shown is not the post the server sees.'); }) });
    const onApproved = vi.fn();
    render(<PostmillApprovalDialog open kind="native-publish" userId={USER} content={content} expectedHash={hash} client={c} onCancel={() => {}} onApproved={onApproved} />);
    fireEvent.click(screen.getByRole('button', { name: 'Publish now to Bluesky' }));
    expect(await screen.findByText(/not the post the server sees/)).toBeTruthy();
    expect(onApproved).not.toHaveBeenCalled();
  });

  test('an approval for different content than the page showed is rejected', async () => {
    const { content, hash } = serverPreview();
    const c = client({ approveNativePublish: vi.fn(async () => ({ ok: true, approval: { contentHash: 'f'.repeat(64) }, summary: {} })) });
    const onApproved = vi.fn();
    render(<PostmillApprovalDialog open kind="native-publish" userId={USER} content={content} expectedHash={hash} client={c} onCancel={() => {}} onApproved={onApproved} />);
    fireEvent.click(screen.getByRole('button', { name: 'Publish now to Bluesky' }));
    expect(await screen.findByText(/changed while it was being approved/)).toBeTruthy();
    expect(onApproved).not.toHaveBeenCalled();
  });
});
