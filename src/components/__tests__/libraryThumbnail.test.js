// Library: a saved result can get a thumbnail from the same Thumbnail drawer the studios use.
import { describe, it, expect, vi, beforeEach } from 'vitest';

const VIDEO = 'https://cdn.example.com/made.mp4';
const PIC = 'https://cdn.example.com/made.png';
const AUDIO = 'https://cdn.example.com/made.mp3';
const THUMB = 'https://cdn.example.com/thumb.png';

const history = vi.hoisted(() => ({ setGenerationThumbnail: vi.fn() }));
vi.mock('../../lib/generationHistory.js', () => ({
  loadGenerationHistory: vi.fn(async () => [
    { id: '1', url: VIDEO, type: 'video', prompt: 'a beach', thumbnail_url: VIDEO, timestamp: '2026-01-03T00:00:00Z', parameters: { aspect_ratio: '9:16' } },
    { id: '2', url: PIC, type: 'image', prompt: 'a dog', thumbnail_url: PIC, timestamp: '2026-01-02T00:00:00Z' },
    { id: '3', url: AUDIO, type: 'audio', prompt: 'a song', thumbnail_url: AUDIO, timestamp: '2026-01-01T00:00:00Z' },
  ]),
  confirmDeleteGeneration: vi.fn(() => true),
  setGenerationThumbnail: history.setGenerationThumbnail,
}));

const modals = vi.hoisted(() => ({ made: [], opened: 0 }));
vi.mock('../modals/TemplateThumbnailModal.jsx', () => ({
  TemplateThumbnailModal: class { constructor(o) { this.o = o; modals.made.push(o); } open() { modals.opened += 1; } },
  mountThumbnailModal: vi.fn(),
}));
vi.mock('../../lib/studioChrome.js', () => ({ mountStudioChrome: vi.fn() }));
vi.mock('../../lib/thumbnails.js', () => ({ createStudioHeader: () => document.createElement('div') }));
vi.mock('../studio/studioVideoPagesButton.js', () => ({ createStudioVideoPagesButton: () => document.createElement('button') }));
vi.mock('../../lib/loading.js', () => ({ showToast: vi.fn() }));
vi.mock('../../lib/apiKeyManager.js', () => ({ apiKeyManager: { getKey: () => '', getMuapiKey: () => '' } }));

import { LibraryPage } from '../LibraryPage.js';
import { showToast } from '../../lib/loading.js';

const settle = async () => { for (let i = 0; i < 8; i++) await new Promise((r) => setTimeout(r, 0)); };
const thumbButtons = (root) => [...root.querySelectorAll('[data-library-action="thumbnail"]')];

describe('Library: add a thumbnail to a saved result', () => {
  let page;
  beforeEach(async () => {
    modals.made.length = 0; modals.opened = 0;
    history.setGenerationThumbnail.mockReset().mockResolvedValue({ thumbnail_url: THUMB, account: 'updated' });
    vi.mocked(showToast).mockClear();
    document.body.innerHTML = '';
    page = LibraryPage();
    document.body.appendChild(page);
    await settle();
  });

  it('offers Thumbnail on images and videos, not on audio', () => {
    expect(thumbButtons(page)).toHaveLength(2);
  });

  it('opens the shared Thumbnail drawer for that result, with its prompt and shape', async () => {
    thumbButtons(page)[0].click();
    await settle();
    expect(modals.opened).toBe(1);
    expect(modals.made[0]).toMatchObject({ layout: 'panel', studioId: 'library', outputType: 'video', aspectRatio: '9:16', brief: 'a beach' });
  });

  it('hands the video itself to the drawer, so its frames can be used; an image gets none', async () => {
    thumbButtons(page)[0].click();
    await settle();
    expect(modals.made[0].videoUrl).toBe(VIDEO);
    thumbButtons(page)[1].click();
    await settle();
    expect(modals.made[1].videoUrl).toBe('');
  });

  it('a result that already has a thumbnail can have it removed without opening the drawer', async () => {
    const removeButtons = () => [...page.querySelectorAll('[data-library-action="remove thumbnail"]')];
    expect(removeButtons()).toHaveLength(0);
    thumbButtons(page)[0].click();
    await settle();
    await modals.made[0].onApply({ imageUrl: THUMB });
    await settle();
    expect(removeButtons()).toHaveLength(1);
    history.setGenerationThumbnail.mockResolvedValue({ thumbnail_url: VIDEO, account: 'updated' });
    const opened = modals.opened;
    removeButtons()[0].click();
    await settle();
    expect(history.setGenerationThumbnail).toHaveBeenLastCalledWith(VIDEO, null, expect.objectContaining({ url: VIDEO }));
    expect(modals.opened).toBe(opened);
    expect(removeButtons()).toHaveLength(0);
    expect(vi.mocked(showToast)).toHaveBeenCalledWith('Thumbnail removed', 'success');
  });

  it('applying keeps the thumbnail on that result and shows it as the video poster', async () => {
    thumbButtons(page)[0].click();
    await settle();
    await modals.made[0].onApply({ imageUrl: THUMB });
    await settle();
    expect(history.setGenerationThumbnail).toHaveBeenCalledWith(VIDEO, THUMB, expect.objectContaining({ url: VIDEO }));
    expect(page.querySelector('video').poster).toBe(THUMB);
    expect(vi.mocked(showToast)).toHaveBeenCalledWith('Thumbnail added', 'success');
  });

  it('an image shows its new thumbnail in the grid', async () => {
    thumbButtons(page)[1].click();
    await settle();
    await modals.made[0].onApply({ imageUrl: THUMB });
    await settle();
    expect([...page.querySelectorAll('img')].some((i) => i.src === THUMB)).toBe(true);
  });

  it('says so when the thumbnail could not be kept, and leaves the card as it was', async () => {
    history.setGenerationThumbnail.mockRejectedValue(new Error('Only a hosted (https) image can be saved as a thumbnail.'));
    thumbButtons(page)[0].click();
    await settle();
    await modals.made[0].onApply({ imageUrl: 'data:image/png;base64,AAAA' });
    await settle();
    expect(vi.mocked(showToast)).toHaveBeenCalledWith('Only a hosted (https) image can be saved as a thumbnail.', 'error', 4000);
    expect(page.querySelector('video').poster).toBeFalsy();
  });

  it('clearing goes back to the result itself', async () => {
    thumbButtons(page)[0].click();
    await settle();
    history.setGenerationThumbnail.mockResolvedValue({ thumbnail_url: VIDEO, account: 'updated' });
    await modals.made[0].onClear();
    await settle();
    expect(history.setGenerationThumbnail).toHaveBeenCalledWith(VIDEO, null, expect.objectContaining({ url: VIDEO }));
    expect(vi.mocked(showToast)).toHaveBeenCalledWith('Thumbnail removed', 'success');
  });
});
