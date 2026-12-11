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
    renderNotice(false, 'Export failed validation');
    expect(notify).toHaveBeenCalledWith(expect.objectContaining({ type: 'studio.render.failed', priority: 'high', toast: 'error', title: 'Export failed validation' }));
  });
  it('before the notification system is running the person still sees the plain toast', () => {
    notify.mockReturnValue(null);
    renderNotice(true, 'Trailer cut exported');
    expect(showToast).toHaveBeenCalledWith('Trailer cut exported');
  });
  it('the call sites never put caught error text into the notification (e.g. a website address)', async () => {
    const fs = await import('node:fs');
    const src = fs.readFileSync('src/components/RenderPage.js', 'utf8');
    const calls = src.split('\n').filter((l) => l.includes('renderNotice(false'));
    expect(calls.length).toBeGreaterThan(0);
    for (const l of calls) expect(l).not.toMatch(/err\.message|inspection\.error|\.message/);
  });
});
