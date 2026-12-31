// PORT-FIX-02 phase 2b (patch 0072): PostmillApprovalDialog kind="native-publish" given a THREAD preview. The same Publish Now step lists EVERY part
// (text, media, first comment last), offers one button, and asks the approval client for ONE thread approval over all of it. The approval client
// is a fake that answers like host-core; no network, no Clerk, no provider.
import React from 'react';
import { describe, test, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, fireEvent, cleanup } from '@testing-library/react';
import PostmillApprovalDialog from '../../components/modals/PostmillApprovalDialog.jsx';
import { buildNativeActionContent } from '../../services/postmill/muapi/src/publish/nativeActionContent';

const USER = 'user_alice';
const DISPLAY = { accountName: 'Alice', accountHandle: 'alice.bsky.social' };
const item = (id, text, media = []) => ({ id, content: `<p>${text}</p>`, media, settings: '{"__type":"bluesky"}' });
const raw = (over = {}) => ({
  provider: 'bluesky', organizationId: 'org_1', integrationId: 'int_1', postId: 'post_1', targetId: 'post_1', settings: '{}',
  items: [
    item('post_1', 'Alpha opening'),
    item('post_2', 'Bravo middle', [{ path: 'https://cdn.example.com/b.jpg', alt: 'b' }]),
    item('post_3', 'Charlie closing'),
    item('post_1:firstComment', 'Delta first comment'),
  ],
  ...over,
});
const serverPreview = (over = {}) => { const b = buildNativeActionContent('thread', raw(over), USER, DISPLAY); if (!b.ok) throw new Error(JSON.stringify(b)); return { content: b.content, hash: b.contentHash }; };

function client() {
  return {
    approveNativePublish: vi.fn(async () => { throw new Error('a thread must never be signed as a single publish'); }),
    approveNativeThread: vi.fn(async (content, extra) => {
      const b = buildNativeActionContent('thread', content, USER, extra.display || {});
      if (!b.ok) throw new Error('bad');
      return {
        ok: true,
        approval: { action: 'thread_native', postId: b.content.postId, targetId: b.content.targetId, contentHash: b.contentHash, itemCount: b.content.items.length, approvedBy: USER, signature: 'sig' },
        summary: b.summary,
      };
    }),
  };
}
beforeEach(() => cleanup());

describe('PostmillApprovalDialog (native-publish, thread)', () => {
  test('lists every part in order with its text and media, first comment last, and approves only on the button press', async () => {
    const { content, hash } = serverPreview();
    const c = client();
    const onApproved = vi.fn();
    render(<PostmillApprovalDialog open kind="native-publish" userId={USER} content={content} expectedHash={hash} display={DISPLAY} client={c} onCancel={() => {}} onApproved={onApproved} />);
    expect(screen.getByText('Publish 4-part thread to Bluesky?')).toBeTruthy();
    const labels = screen.getAllByText(/^(Part \d+|First comment)$/).map((n) => n.textContent);
    expect(labels).toEqual(['Part 1', 'Part 2', 'Part 3', 'First comment']);
    for (const text of ['Alpha opening', 'Bravo middle', 'Charlie closing', 'Delta first comment']) expect(screen.getByText(new RegExp(text))).toBeTruthy();
    expect(screen.getByText(/https:\/\/cdn\.example\.com\/b\.jpg/)).toBeTruthy();
    expect(screen.getByText(/alice\.bsky\.social/)).toBeTruthy();
    expect(screen.getByText(/the thread stops there/)).toBeTruthy();
    // the order on screen is the order that is hashed and published
    const html = document.body.textContent;
    expect(['Alpha opening', 'Bravo middle', 'Charlie closing', 'Delta first comment'].map((t) => html.indexOf(t))).toEqual(['Alpha opening', 'Bravo middle', 'Charlie closing', 'Delta first comment'].map((t) => html.indexOf(t)).sort((a, b) => a - b));
    expect(c.approveNativeThread).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Publish 4-part thread to Bluesky' }));
    await waitFor(() => expect(onApproved).toHaveBeenCalledTimes(1));
    expect(c.approveNativePublish).not.toHaveBeenCalled();
    expect(c.approveNativeThread).toHaveBeenCalledTimes(1);
    expect(c.approveNativeThread.mock.calls[0][0]).toEqual(content);
    expect(c.approveNativeThread.mock.calls[0][1]).toMatchObject({ contentHash: hash });
    expect(onApproved.mock.calls[0][0].approval).toMatchObject({ action: 'thread_native', postId: 'post_1', targetId: 'post_1', contentHash: hash, itemCount: 4, approvedBy: USER });
  });

  test('cancel approves nothing', () => {
    const { content, hash } = serverPreview();
    const c = client();
    const onCancel = vi.fn();
    render(<PostmillApprovalDialog open kind="native-publish" userId={USER} content={content} expectedHash={hash} client={c} onCancel={onCancel} onApproved={() => {}} />);
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onCancel).toHaveBeenCalled();
    expect(c.approveNativeThread).not.toHaveBeenCalled();
  });

  test('a part edited after the server hashed it (or a part added or dropped) gets no button', () => {
    const { content, hash } = serverPreview();
    const items = content.items;
    for (const edited of [
      items.map((i, n) => (n === 1 ? { ...i, content: '<p>Bravo EDITED</p>' } : i)),
      items.slice(0, 3),
      [...items, item('post_9', 'Extra')],
      [items[0], items[2], items[1], items[3]],
    ]) {
      cleanup();
      const c = client();
      render(<PostmillApprovalDialog open kind="native-publish" userId={USER} content={{ ...content, items: edited }} expectedHash={hash} client={c} onCancel={() => {}} onApproved={() => {}} />);
      expect(screen.queryByRole('button', { name: /thread to Bluesky/ })).toBeNull();
      expect(screen.getByRole('alert').textContent).toMatch(/(no longer matches|cannot be published)/);
    }
  });

  test('another signed-in person, or nobody, gets no button', () => {
    const { content, hash } = serverPreview();
    render(<PostmillApprovalDialog open kind="native-publish" userId="user_mallory" content={content} expectedHash={hash} client={client()} onCancel={() => {}} onApproved={() => {}} />);
    expect(screen.queryByRole('button', { name: /thread to Bluesky/ })).toBeNull();
    cleanup();
    render(<PostmillApprovalDialog open kind="native-publish" userId={null} content={content} expectedHash={hash} client={client()} onCancel={() => {}} onApproved={() => {}} />);
    expect(screen.getByRole('alert').textContent).toMatch(/signed in/);
    expect(screen.queryByRole('button', { name: /thread to Bluesky/ })).toBeNull();
  });

  test('a provider that cannot publish a thread, a one-part "thread" and a scheduled part are refused before any button', () => {
    const { content, hash } = serverPreview();
    const items = content.items;
    for (const bad of [
      { ...content, provider: 'wordpress' },
      { ...content, items: items.slice(0, 1) },
      { ...content, items: items.map((i, n) => (n === 2 ? { ...i, settings: '{"scheduleDate":"2030-01-01"}' } : i)) },
    ]) {
      cleanup();
      render(<PostmillApprovalDialog open kind="native-publish" userId={USER} content={bad} expectedHash={hash} client={client()} onCancel={() => {}} onApproved={() => {}} />);
      expect(screen.queryByRole('button', { name: /thread to/ })).toBeNull();
      expect(screen.getByRole('alert')).toBeTruthy();
    }
  });
});
