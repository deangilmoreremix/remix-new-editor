// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';

const { list, enable, orphans, unpub, client } = vi.hoisted(() => ({ list: vi.fn(), enable: vi.fn(), orphans: vi.fn(), unpub: vi.fn(), client: vi.fn() }));
vi.mock('@cinegen/components/leads/use-publish', () => ({ getClient: client }));
vi.mock('@cinegen/lib/leads/project-link', () => ({ listUnlinkedVideos: list, enableRetargetForVideo: enable, listOrphanedPublished: orphans, unpublishOrphanedVideo: unpub }));

import { UnlinkedVideos } from '@cinegen/components/overview/unlinked-videos';

beforeEach(() => { (window as unknown as { Clerk: unknown }).Clerk = { user: { id: 'u1' } }; list.mockReset(); enable.mockReset(); orphans.mockReset(); orphans.mockResolvedValue({ items: [], capped: false }); unpub.mockReset(); client.mockReset(); client.mockResolvedValue({}); });
afterEach(() => { cleanup(); delete (window as unknown as { Clerk?: unknown }).Clerk; });

describe('Videos without Retarget', () => {
  it('draws nothing when every video is already connected', async () => {
    list.mockResolvedValue([]);
    const { container } = render(<UnlinkedVideos />);
    await waitFor(() => expect(list).toHaveBeenCalled());
    expect(container).toBeEmptyDOMElement();
  });
  it('turns Retarget on for one video, removes it from the list and tells the overview to refresh', async () => {
    list.mockResolvedValue([{ id: 'a1', title: 'Promo', published: true }, { id: 'b2', title: 'Old', published: false }]);
    enable.mockResolvedValue('row');
    const onEnabled = vi.fn();
    render(<UnlinkedVideos onEnabled={onEnabled} />);
    fireEvent.click((await screen.findAllByRole('button', { name: 'Turn on Retarget' }))[0]);
    await waitFor(() => expect(enable).toHaveBeenCalledWith(expect.anything(), 'a1'));
    await waitFor(() => expect(screen.queryByText('Promo')).not.toBeInTheDocument());
    expect(screen.getByText(/Old/)).toBeInTheDocument();
    expect(onEnabled).toHaveBeenCalledTimes(1);
  });
  it('shows the error and keeps the video when it fails', async () => {
    list.mockResolvedValue([{ id: 'a1', title: 'Promo', published: true }]);
    enable.mockRejectedValue(new Error('Could not read the video'));
    render(<UnlinkedVideos />);
    fireEvent.click(await screen.findByRole('button', { name: 'Turn on Retarget' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Could not read the video');
    expect(screen.getByText('Promo')).toBeInTheDocument();
  });
});

describe('Published videos whose project was deleted', () => {
  it('lists them, and Unpublish takes one offline, removes it and tells the overview to refresh', async () => {
    list.mockResolvedValue([]);
    orphans.mockResolvedValue({ items: [{ id: 'o1', title: 'Old promo' }, { id: 'o2', title: 'Other' }], capped: false });
    unpub.mockResolvedValue(undefined);
    const onEnabled = vi.fn();
    render(<UnlinkedVideos onEnabled={onEnabled} />);
    expect(await screen.findByText('Old promo')).toBeInTheDocument();
    expect(screen.getByTestId('orphaned-videos')).toHaveTextContent(/still live at their public link/);
    fireEvent.click(screen.getAllByRole('button', { name: 'Unpublish' })[0]);
    await waitFor(() => expect(unpub).toHaveBeenCalledWith(expect.anything(), 'o1'));
    await waitFor(() => expect(screen.queryByText('Old promo')).not.toBeInTheDocument());
    expect(screen.getByText('Other')).toBeInTheDocument();
    expect(onEnabled).toHaveBeenCalledTimes(1);
  });
  it('shows the error and keeps the video when unpublishing fails', async () => {
    list.mockResolvedValue([]);
    orphans.mockResolvedValue({ items: [{ id: 'o1', title: 'Old promo' }], capped: false });
    unpub.mockRejectedValue(new Error('Could not unpublish the video'));
    render(<UnlinkedVideos />);
    fireEvent.click(await screen.findByRole('button', { name: 'Unpublish' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Could not unpublish the video');
    expect(screen.getByText('Old promo')).toBeInTheDocument();
  });
  it('draws nothing when the list cannot be read', async () => {
    list.mockResolvedValue([]);
    orphans.mockRejectedValue(new Error('no'));
    const { container } = render(<UnlinkedVideos />);
    await waitFor(() => expect(orphans).toHaveBeenCalled());
    expect(container).toBeEmptyDOMElement();
  });
  it('draws nothing, and raises no unhandled error, when the sign-in check fails', async () => {
    client.mockRejectedValue(new Error('token'));
    const { container } = render(<UnlinkedVideos />);
    await waitFor(() => expect(client).toHaveBeenCalled());
    expect(list).not.toHaveBeenCalled();
    expect(container).toBeEmptyDOMElement();
  });
  it('looks again when a project is deleted elsewhere on the page', async () => {
    list.mockResolvedValue([]);
    orphans.mockResolvedValueOnce({ items: [], capped: false }).mockResolvedValue({ items: [{ id: 'o9', title: 'Just deleted' }], capped: false });
    const { container } = render(<UnlinkedVideos />);
    await waitFor(() => expect(orphans).toHaveBeenCalledTimes(1));
    expect(container).toBeEmptyDOMElement();
    window.dispatchEvent(new CustomEvent('remix:projects-changed'));
    expect(await screen.findByText('Just deleted')).toBeInTheDocument();
  });
  it('says so and looks again when the project was restored after the list loaded', async () => {
    list.mockResolvedValue([]);
    orphans.mockResolvedValueOnce({ items: [{ id: 'o1', title: 'Old promo' }], capped: false }).mockResolvedValue({ items: [], capped: false });
    unpub.mockRejectedValue(new Error('This video\'s project was restored, so it was left published.'));
    const { container } = render(<UnlinkedVideos />);
    fireEvent.click(await screen.findByRole('button', { name: 'Unpublish' }));
    await waitFor(() => expect(orphans).toHaveBeenCalledTimes(2));
    expect(container).toBeEmptyDOMElement(); // the refreshed list no longer has it
  });
  it('keeps the newest result when two loads overlap and the older one finishes last', async () => {
    list.mockResolvedValue([]);
    let releaseOld: (v: unknown) => void = () => {};
    orphans.mockReturnValueOnce(new Promise((r) => { releaseOld = r; })).mockResolvedValue({ items: [{ id: 'o9', title: 'Just deleted' }], capped: false });
    render(<UnlinkedVideos />);
    await waitFor(() => expect(orphans).toHaveBeenCalledTimes(1));
    window.dispatchEvent(new CustomEvent('remix:projects-changed')); // a second, newer load
    expect(await screen.findByText('Just deleted')).toBeInTheDocument();
    releaseOld({ items: [], capped: false }); // the first, older load now finishes with a stale empty list
    await new Promise((r) => setTimeout(r, 20));
    expect(screen.getByText('Just deleted')).toBeInTheDocument();
  });
  it('tells the owner when only the most recent videos were checked, with or without orphans', async () => {
    list.mockResolvedValue([]);
    orphans.mockResolvedValue({ items: [], capped: true });
    const { unmount } = render(<UnlinkedVideos />);
    expect(await screen.findByTestId('orphan-scan-capped')).toHaveTextContent('1,000 most recently updated');
    expect(screen.queryByRole('button', { name: 'Unpublish' })).not.toBeInTheDocument();
    unmount();
    orphans.mockResolvedValue({ items: [{ id: 'o1', title: 'Old promo' }], capped: true });
    render(<UnlinkedVideos />);
    expect(await screen.findByTestId('orphan-scan-capped')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Unpublish' })).toBeInTheDocument();
  });
  it('says nothing about a cap when every video was checked', async () => {
    list.mockResolvedValue([]);
    orphans.mockResolvedValue({ items: [{ id: 'o1', title: 'Old promo' }], capped: false });
    render(<UnlinkedVideos />);
    await screen.findByRole('button', { name: 'Unpublish' });
    expect(screen.queryByTestId('orphan-scan-capped')).not.toBeInTheDocument();
  });
  it('shows both lists together, each with its own button', async () => {
    list.mockResolvedValue([{ id: 'a1', title: 'Promo', published: true }]);
    orphans.mockResolvedValue({ items: [{ id: 'o1', title: 'Old promo' }], capped: false });
    render(<UnlinkedVideos />);
    expect(await screen.findByRole('button', { name: 'Turn on Retarget' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Unpublish' })).toBeInTheDocument();
  });
});
