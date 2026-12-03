import { describe, it, expect, vi, beforeEach } from 'vitest';

const notify = vi.hoisted(() => vi.fn());
const showToast = vi.hoisted(() => vi.fn());
vi.mock('../lib/notifications/index.js', () => ({ notify }));
vi.mock('../lib/loading.js', async (orig) => ({ ...(await orig()), showToast }));

import { renderNotice } from '../components/RenderPage.js';

beforeEach(() => { notify.mockReset(); showToast.mockReset(); });

describe('render export results', () => {
  it('a success is recorded with the same message the person used to see (a success toast)', () => {
    notify.mockReturnValue({ id: 'x' });
    renderNotice(true, 'Video exported successfully');
    expect(notify).toHaveBeenCalledWith(expect.objectContaining({ type: 'studio.render.completed', title: 'Video exported successfully', toast: 'success', category: 'video_production', url: '/render' }));
    expect(showToast).not.toHaveBeenCalled();                                    // one message, not two
  });
  it('a failure is recorded as high priority with an error toast', () => {
    notify.mockReturnValue({ id: 'x' });
    renderNotice(false, 'Export failed validation: no audio');
    expect(notify).toHaveBeenCalledWith(expect.objectContaining({ type: 'studio.render.failed', priority: 'high', toast: 'error', title: 'Export failed validation: no audio' }));
  });
  it('before the notification system is running the person still sees the plain toast', () => {
    notify.mockReturnValue(null);
    renderNotice(true, 'Trailer cut exported');
    expect(showToast).toHaveBeenCalledWith('Trailer cut exported');
  });
});
