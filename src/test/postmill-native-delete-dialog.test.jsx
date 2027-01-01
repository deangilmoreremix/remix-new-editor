// PORT-FIX-02 phase 2c: PostmillApprovalDialog kind="native-action" action="delete". The dialog names the platform account and the REMOTE post (id
// and link) the server stored, offers one "Delete from <platform>" button, and asks the approval client for ONE delete approval. The client is a
// fake that answers like host-core; no network, no Clerk, no provider.
import React from 'react';
import { describe, test, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, fireEvent, cleanup } from '@testing-library/react';
import PostmillApprovalDialog from '../../components/modals/PostmillApprovalDialog.jsx';
import { buildNativeActionContent } from '../../services/postmill/muapi/src/publish/nativeActionContent';

const USER = 'user_alice';
const DISPLAY = { accountName: 'Alice', accountHandle: 'alice.bsky.social' };
const URI = 'at://did:plc:z72i7hdynmk6r22z27h6tvur/app.bsky.feed.post/3kpublishedaa';
const LINK = 'https://bsky.app/profile/alice.bsky.social/post/3kpublishedaa';
const raw = (over = {}) => ({ provider: 'bluesky', organizationId: 'org_1', integrationId: 'int_1', postId: 'post_1', targetId: URI, settings: { releaseURL: LINK }, ...over });
const serverPreview = (over = {}) => {
  const b = buildNativeActionContent('delete', raw(over), USER, DISPLAY);
  if (!b.ok) throw new Error(JSON.stringify(b));
  return { content: b.content, hash: b.contentHash };
};

function client() {
  return {
    approveNativePublish: vi.fn(async () => { throw new Error('a delete must never be signed as a publish'); }),
    approveNativeThread: vi.fn(async () => { throw new Error('a delete must never be signed as a thread'); }),
    approveNativeDelete: vi.fn(async (content, extra) => {
      const b = buildNativeActionContent('delete', content, USER, extra.display || {});
      if (!b.ok) throw new Error('bad');
      return { ok: true, approval: { action: 'delete_native', postId: b.content.postId, targetId: b.content.targetId, contentHash: b.contentHash, approvedBy: USER, signature: 'sig' }, summary: b.summary };
    }),
  };
}
const props = (over = {}) => {
  const { content, hash } = serverPreview();
  return { open: true, kind: 'native-action', action: 'delete', userId: USER, content, expectedHash: hash, display: DISPLAY, onCancel: () => {}, onApproved: () => {}, ...over };
};
beforeEach(() => cleanup());

describe('PostmillApprovalDialog (native-action, delete)', () => {
  test('names the platform account, the remote post id and link, and approves only on the button press', async () => {
    const c = client();
    const onApproved = vi.fn();
    const p = props({ client: c, onApproved });
    render(<PostmillApprovalDialog {...p} />);
    expect(screen.getByText('Delete from Bluesky?')).toBeTruthy();
    expect(screen.getByText(/Bluesky - Alice \(alice\.bsky\.social\)/)).toBeTruthy();
    expect(screen.getByText(URI)).toBeTruthy();
    expect(screen.getByText(LINK)).toBeTruthy();
    expect(screen.getByText('post_1')).toBeTruthy();
    expect(screen.getByText(/never deletes it on Bluesky/)).toBeTruthy();
    expect(c.approveNativeDelete).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Delete from Bluesky' }));
    await waitFor(() => expect(onApproved).toHaveBeenCalledTimes(1));
    expect(c.approveNativePublish).not.toHaveBeenCalled();
    expect(c.approveNativeThread).not.toHaveBeenCalled();
    expect(c.approveNativeDelete).toHaveBeenCalledTimes(1);
    expect(c.approveNativeDelete.mock.calls[0][0]).toEqual(p.content);
    expect(c.approveNativeDelete.mock.calls[0][1]).toMatchObject({ contentHash: p.expectedHash });
    expect(onApproved.mock.calls[0][0].approval).toMatchObject({ action: 'delete_native', postId: 'post_1', targetId: URI, contentHash: p.expectedHash, approvedBy: USER });
  });

  test('cancel approves nothing', () => {
    const c = client();
    const onCancel = vi.fn();
    render(<PostmillApprovalDialog {...props({ client: c, onCancel })} />);
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onCancel).toHaveBeenCalled();
    expect(c.approveNativeDelete).not.toHaveBeenCalled();
  });

  test('a remote id or link changed after the server hashed it gets no button', () => {
    const { content } = serverPreview();
    for (const edited of [
      { ...content, targetId: 'at://did:plc:z72i7hdynmk6r22z27h6tvur/app.bsky.feed.post/3kotherpostaa' },
      { ...content, postId: 'post_2' },
      { ...content, integrationId: 'int_2' },
      { ...content, settings: JSON.stringify({ releaseURL: 'https://evil.example/x' }) },
    ]) {
      cleanup();
      const c = client();
      render(<PostmillApprovalDialog {...props({ client: c, content: edited })} />);
      expect(screen.queryByRole('button', { name: /^Delete from/ })).toBeNull();
      expect(screen.getByText('This post changed')).toBeTruthy();
      expect(c.approveNativeDelete).not.toHaveBeenCalled();
    }
  });

  test('a signed-out person gets no button', () => {
    const c = client();
    render(<PostmillApprovalDialog {...props({ client: c, userId: null })} />);
    expect(screen.queryByRole('button', { name: /^Delete from/ })).toBeNull();
    expect(screen.getByText('Sign in to delete')).toBeTruthy();
    expect(c.approveNativeDelete).not.toHaveBeenCalled();
  });

  test('a link that is not https is not shown', () => {
    const { content, hash } = serverPreview({ settings: { releaseURL: 'javascript:alert(1)' } });
    render(<PostmillApprovalDialog {...props({ client: client(), content, expectedHash: hash })} />);
    expect(screen.queryByText(/javascript:/)).toBeNull();
    expect(screen.queryByText('Link')).toBeNull();
  });

  test('an approval for different content is refused and nothing is reported as approved', async () => {
    const c = client();
    c.approveNativeDelete.mockResolvedValueOnce({ ok: true, approval: { action: 'delete_native', contentHash: 'f'.repeat(64) }, summary: {} });
    const onApproved = vi.fn();
    render(<PostmillApprovalDialog {...props({ client: c, onApproved })} />);
    fireEvent.click(screen.getByRole('button', { name: 'Delete from Bluesky' }));
    expect((await screen.findByRole('alert')).textContent).toMatch(/changed while it was being approved/);
    expect(onApproved).not.toHaveBeenCalled();
  });

  test('a failing host signer shows the reason and can be retried', async () => {
    const c = client();
    c.approveNativeDelete.mockRejectedValueOnce(new Error('Approval service unavailable.'));
    const onApproved = vi.fn();
    render(<PostmillApprovalDialog {...props({ client: c, onApproved })} />);
    fireEvent.click(screen.getByRole('button', { name: 'Delete from Bluesky' }));
    expect((await screen.findByRole('alert')).textContent).toContain('Approval service unavailable.');
    expect(onApproved).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Delete from Bluesky' }));
    await waitFor(() => expect(onApproved).toHaveBeenCalledTimes(1));
  });
});
