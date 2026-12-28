// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { buildImageActions } from '../imageActions.js';

const URL0 = 'https://x.test/a.jpg';
const DATA = 'data:image/png;base64,AAAA';
let deps; let toast; let url;
const tick = () => new Promise((r) => setTimeout(r, 0));
const make = (over = {}) => buildImageActions({
  item: { title: 'T', prompt: 'a prompt', studio: 'viral' }, getUrl: () => url, sourceUrl: 'https://x.com/p/1',
  onCreateStyle: vi.fn(), toast, deps, ...over,
});
const labels = (a) => [...[...a.element.querySelectorAll('button')].map((b) => b.textContent), ...a.actions.map((x) => x.label)];
const run = async (a, id) => { a.actions.find((x) => x.id === id).onClick(); await tick(); await tick(); };

beforeEach(() => {
  url = URL0; toast = vi.fn();
  deps = {
    stagePrefill: vi.fn(), navigate: vi.fn(), openPersonalization: vi.fn(), openVideoPages: vi.fn(),
    openSocialPublish: vi.fn(), uploadImage: vi.fn(async () => 'https://store.test/e.png'),
    saveFile: vi.fn(async () => {}), openWindow: vi.fn(), hide: vi.fn(),
  };
});

describe('viral image actions', () => {
  it('lists the buttons in the approved order', () => {
    expect(labels(make())).toEqual(['Download image', 'Get link', 'Publish to Social', 'Personalize', 'Video Pages',
      'Create This Style', 'Regenerate', 'Save to Assets', 'Source']);
  });
  it('shows Source only for a web link and never Delete', () => {
    for (const sourceUrl of ['', 'javascript:alert(1)']) {
      const l = labels(make({ sourceUrl }));
      expect(l).not.toContain('Source');
      expect(l).not.toContain('Delete');
    }
  });
  it('Regenerate stages the prompt in Image Studio and generates nothing', async () => {
    await run(make(), 'regenerate');
    expect(deps.stagePrefill).toHaveBeenCalledWith(expect.objectContaining({ route: 'image', prompt: 'a prompt', autoGenerate: false }));
    expect(deps.navigate).toHaveBeenCalledWith('image');
  });
  it('an edited picture is uploaded before Video Pages or Publish', async () => {
    url = DATA;
    const a = make();
    await run(a, 'video-pages');
    expect(deps.openVideoPages).toHaveBeenCalledWith(expect.objectContaining({ type: 'image', url: 'https://store.test/e.png' }));
    a.element.querySelector('[data-publish]').click(); await tick(); await tick();
    expect(deps.openSocialPublish).toHaveBeenCalledWith(expect.objectContaining({ mediaUrl: 'https://store.test/e.png' }));
    expect(deps.uploadImage).toHaveBeenCalledTimes(1);
  });
  it('a failed upload says so and opens nothing', async () => {
    url = DATA;
    deps.uploadImage.mockRejectedValue(new Error('Sign in to save assets.'));
    await run(make(), 'video-pages');
    expect(toast).toHaveBeenCalledWith('Sign in to save assets.');
    expect(deps.openVideoPages).not.toHaveBeenCalled();
  });
  it('an unedited picture is used as it is', async () => {
    await run(make(), 'personalize');
    expect(deps.openPersonalization).toHaveBeenCalledWith(expect.objectContaining({ mediaUrl: URL0, mediaType: 'image' }));
    expect(deps.uploadImage).not.toHaveBeenCalled();
  });
});

describe('a destination that fails to open', () => {
  it.each(['personalize', 'video-pages'])('%s keeps the viewer open', async (id) => {
    deps.openPersonalization.mockRejectedValue(new Error('boom'));
    deps.openVideoPages.mockRejectedValue(new Error('boom'));
    await run(make(), id);
    expect(deps.hide).not.toHaveBeenCalled();
    expect(toast).toHaveBeenCalledWith('boom');
  });
  it('Regenerate keeps the viewer open and says why', async () => {
    deps.stagePrefill.mockRejectedValue(new Error('no room'));
    await run(make(), 'regenerate');
    expect(deps.hide).not.toHaveBeenCalled();
    expect(toast).toHaveBeenCalledWith('no room');
  });
});
