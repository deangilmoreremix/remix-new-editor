import { describe, it, expect, vi, beforeEach } from 'vitest';

// Mock router so navigate is controlled in tests.
vi.mock('../lib/router.js', () => ({
  navigate: vi.fn(),
}));

// Use vi.hoisted so mock data is initialized before any vi.mock factory runs.
const { mockMinimaxDemos, mockAcademyAdapters } = vi.hoisted(() => {
  return {
    mockMinimaxDemos: [
      {
        slug: 'luxury-perfume-commercial',
        title: 'Luxury perfume commercial',
        category: 'Commercial',
        tags: ['product', 'luxury'],
        sourceAuthor: '@CaliraVal',
        sourceUrl: 'https://x.com/CaliraVal/status/2083059583308751079',
      },
    ],
    mockAcademyAdapters: [
      {
        id: 'gripmount-ad2-problem-first',
        studio: 'commercial',
        prompt: 'UGC commercial ad opening',
        stylePreset: 'UGC',
        aspectRatio: '9:16',
        duration: 15,
        tags: ['ugc', 'commercial'],
      },
    ],
  };
});

vi.mock('../data/minimaxH3Demos.js', () => ({
  get minimaxH3Demos() { return mockMinimaxDemos; },
  MINIMAX_MODEL: 'MiniMax Hailuo 3 (H3)',
  getCreateTarget: (demo) => ({
    route: 'commercial',
    params: { template: `minimax-h3-${demo.slug}`, ref: 'minimax-h3' },
    href: `/?template=minimax-h3-${demo.slug}&ref=minimax-h3#/commercial`,
  }),
  loadDemoPrompt: vi.fn(async (slug) => `Mocked prompt for ${slug}`),
  CATEGORY_ROUTES: { Commercial: 'commercial' },
  DEFAULT_CREATE_ROUTE: 'video',
  TEMPLATE_PREFIX: 'minimax-h3-',
}));

vi.mock('../data/beatapiMinimaxH3Demos.js', () => ({
  get minimaxH3Demos() { return mockMinimaxDemos; },
  MINIMAX_MODEL: 'MiniMax Hailuo 3 (H3)',
  CATEGORY_ROUTES: { Commercial: 'commercial' },
  DEFAULT_CREATE_ROUTE: 'video',
  TEMPLATE_PREFIX: 'minimax-h3-',
  getCreateTarget: (demo) => ({
    route: 'commercial',
    params: { template: `minimax-h3-${demo.slug}`, ref: 'minimax-h3' },
    href: `/?template=minimax-h3-${demo.slug}&ref=minimax-h3#/commercial`,
  }),
  loadDemoPrompt: vi.fn(async (slug) => `Mocked beatapi prompt for ${slug}`),
}));

vi.mock('../data/beatapiSeedance25Demos.js', () => ({
  get seedance25Demos() { return []; },
  SEEDANCE_MODEL: 'Seedance 2.5 (ByteDance)',
  SEEDANCE_CATEGORIES: ['All', 'Action', 'Animation', 'Cinema', 'Commercial', 'Fashion', 'Social'],
  CATEGORY_ROUTES: { Action: 'cinema', Animation: 'cinema', Cinema: 'cinema', Commercial: 'commercial', Social: 'video' },
  DEFAULT_CREATE_ROUTE: 'video',
  TEMPLATE_PREFIX: 'seedance-2.5-',
  getCreateTarget: (demo) => ({
    route: 'video',
    params: { template: `seedance-2.5-${demo.slug}`, ref: 'seedance-2.5' },
    href: `/?template=seedance-2.5-${demo.slug}&ref=seedance-2.5#/video`,
  }),
  getCreateUrl: (demo) => '',
  loadDemoPrompt: vi.fn(async (slug) => `Mocked seedance prompt for ${slug}`),
}));

vi.mock('../data/zeroLuDemos.js', () => ({
  get zeroLuDemos() { return []; },
  ZERO_LU_MODEL: 'Seedance 2.0 (Bytedance)',
  ZERO_LU_CATEGORIES: ['Animation', 'Cinema', 'Commercial', 'Social', 'UGC', 'VFX'],
  CATEGORY_ROUTES: { Cinema: 'cinema', Commercial: 'commercial', Social: 'video' },
  DEFAULT_CREATE_ROUTE: 'video',
  TEMPLATE_PREFIX: 'seedance-2.0-',
  getCreateTarget: (demo) => ({
    route: 'video',
    params: { template: `seedance-2.0-${demo.slug}`, ref: 'seedance-2.0' },
    href: `/?template=seedance-2.0-${demo.slug}&ref=seedance-2.0#/video`,
  }),
  getCreateUrl: (demo) => '',
  loadDemoPrompt: vi.fn(async (slug) => `Mocked zerolu prompt for ${slug}`),
  getDemoBySlug: vi.fn(),
  requireDemo: vi.fn(),
  getDemosByCategory: vi.fn(),
  getCategoryCounts: vi.fn(),
  ratioToNumber: vi.fn(),
  formatDuration: vi.fn(),
}));

vi.mock('../data/academyStudioAdapters.js', () => ({
  get ACADEMY_STUDIO_ADAPTERS() { return mockAcademyAdapters; },
  getAcademyCreateTarget: (assetId) => {
    const adapter = mockAcademyAdapters.find((a) => a.id === assetId);
    if (!adapter) return null;
    return {
      route: adapter.studio,
      params: {
        prompt: adapter.prompt,
        style: adapter.stylePreset,
        aspect_ratio: adapter.aspectRatio,
        duration: adapter.duration,
        'academy-template': assetId,
      },
    };
  },
  getAcademyAssetsForStudio: (studioId) =>
    mockAcademyAdapters.filter((a) => a.studio === studioId),
}));

import { handleCreateThisStyle, handleViewPrompt } from '../lib/exampleGalleryBridge.js';
import { getAssetsForStudio, getAssetById, getAllExampleAssets } from '../data/exampleGalleryAssets.js';
import { getMinimaxTemplateById, getAllMinimaxTemplates } from '../lib/minimaxTemplates.js';
import { getAcademyCreateTarget, getAcademyAssetsForStudio } from '../data/academyStudioAdapters.js';
import ExampleGallery from '../components/studios/ExampleGallery.js';

describe('exampleGalleryBridge', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
    vi.clearAllMocks();
  });

  describe('handleCreateThisStyle', () => {
    it('navigates to the MiniMax create target for minimax source', async () => {
      const { navigate } = await import('../lib/router.js');
      const asset = { source: 'minimax', slug: 'luxury-perfume-commercial', title: 'Luxury perfume commercial' };
      await handleCreateThisStyle(asset);
      expect(navigate).toHaveBeenCalledWith('commercial', {
        template: 'minimax-h3-luxury-perfume-commercial',
        ref: 'minimax-h3',
      });
    });

    it('navigates to the academy create target for academy source', async () => {
      const { navigate } = await import('../lib/router.js');
      const asset = { source: 'academy', id: 'gripmount-ad2-problem-first' };
      await handleCreateThisStyle(asset);
      expect(navigate).toHaveBeenCalledWith('commercial', {
        prompt: 'UGC commercial ad opening',
        style: 'UGC',
        aspect_ratio: '9:16',
        duration: 15,
        'academy-template': 'gripmount-ad2-problem-first',
      });
    });

    it('closes the open preview modal and stages the prompt for the studio', async () => {
      const { openAssetDetail } = await import('../lib/exampleGalleryBridge.js');
      const { peekStudioPrefill } = await import('../lib/studioPrefill.js');
      const asset = { source: 'minimax', slug: 'luxury-perfume-commercial', title: 'Luxury perfume commercial' };
      const view = openAssetDetail(asset);
      await view.ready;
      expect(document.body.querySelector('.mdv-overlay')).toBeTruthy();
      await handleCreateThisStyle(asset);
      expect(document.body.querySelector('.mdv-overlay')).toBeNull();
      expect(document.body.style.overflow).toBe('');
      const staged = peekStudioPrefill();
      expect(staged.route).toBe('commercial');
      expect(staged.prompt).toBe('Mocked prompt for luxury-perfume-commercial');
    });

    it('keeps the gallery studio for an academy item borrowed into another studio', async () => {
      const { navigate } = await import('../lib/router.js');
      const asset = { source: 'academy', id: 'gripmount-ad2-problem-first', studio: 'character', pooledFrom: 'image' };
      await handleCreateThisStyle(asset);
      // The destination is the studio the card was shown in; the template's own
      // parameters (style, aspect ratio, duration) are kept.
      expect(navigate).toHaveBeenCalledWith('character', {
        prompt: 'UGC commercial ad opening',
        style: 'UGC',
        aspect_ratio: '9:16',
        duration: 15,
        'academy-template': 'gripmount-ad2-problem-first',
      });
    });

    it('keeps a video clip in the Video gallery when its source category routes to a non-video studio', async () => {
      const { navigate } = await import('../lib/router.js');
      // The mocked minimax source routes this clip's category to `commercial`.
      await handleCreateThisStyle({
        source: 'minimax', slug: 'luxury-perfume-commercial', title: 'Luxury perfume commercial',
        mediaType: 'video', studio: 'video',
      });
      // Same studio as the gallery, with the clip's own template settings kept.
      expect(navigate).toHaveBeenCalledWith('video', {
        template: 'minimax-h3-luxury-perfume-commercial',
        ref: 'minimax-h3',
      });
    });

    it('does the same in the Cinema gallery', async () => {
      const { navigate } = await import('../lib/router.js');
      await handleCreateThisStyle({
        source: 'minimax', slug: 'luxury-perfume-commercial', title: 'Luxury perfume commercial',
        mediaType: 'video', studio: 'cinema',
      });
      expect(navigate).toHaveBeenCalledWith('cinema', {
        template: 'minimax-h3-luxury-perfume-commercial',
        ref: 'minimax-h3',
      });
    });

    it('opens an image preview, not a video, for an image that keeps its URL in videoSrc', async () => {
      const { openAssetDetail } = await import('../lib/exampleGalleryBridge.js');
      const image = {
        source: 'academy', id: 'academy:perfume', title: 'Perfume Bottle Studio', prompt: 'p',
        mediaType: 'image', videoSrc: '/img/perfume.jpg', thumbnail: '/img/perfume.jpg',
      };
      const view = openAssetDetail(image);
      await view.ready;
      expect(document.body.querySelector('.mdv-overlay')).toBeTruthy();
      expect(document.body.querySelector('.mdv-overlay video')).toBeNull();
    });

    it('still opens a video preview for a video asset', async () => {
      const { openAssetDetail } = await import('../lib/exampleGalleryBridge.js');
      const clip = {
        source: 'minimax', slug: 'luxury-perfume-commercial', title: 'Luxury perfume commercial', prompt: 'p',
        mediaType: 'video', videoSrc: '/clips/perfume.webm', thumbnail: '/clips/perfume.webp',
      };
      const view = openAssetDetail(clip);
      await view.ready;
      expect(document.body.querySelector('.mdv-overlay video')).toBeTruthy();
    });

    it('fills the destination studio prompt field', async () => {
      const { navigate } = await import('../lib/router.js');
      navigate.mockImplementationOnce(async () => {
        const ta = document.createElement('textarea');
        ta.setAttribute('data-studio-prompt', '');
        document.body.appendChild(ta);
      });
      const asset = { source: 'youmind', studio: 'image', title: 'Neon portrait', prompt: 'neon portrait prompt' };
      await handleCreateThisStyle(asset);
      expect(navigate).toHaveBeenCalledWith('image', {});
      expect(document.querySelector('[data-studio-prompt]').value).toBe('neon portrait prompt');
    });

    it('does not throw when navigation fails', async () => {
      const { navigate } = await import('../lib/router.js');
      navigate.mockImplementationOnce(async () => { throw new Error('router down'); });
      const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
      await expect(
        handleCreateThisStyle({ source: 'youmind', studio: 'image', title: 'X', prompt: 'p' })
      ).resolves.toBeUndefined();
      expect(spy).toHaveBeenCalled();
      spy.mockRestore();
    });

    it('falls back to the asset studio for unmapped sources', async () => {
      const { navigate } = await import('../lib/router.js');
      await handleCreateThisStyle({ source: 'other', studio: 'cinema', title: 'X' });
      expect(navigate).toHaveBeenCalledWith('cinema', {});
    });

    it('falls back to video with empty prompt for unknown academy asset', async () => {
      const { navigate } = await import('../lib/router.js');
      const asset = { source: 'academy', id: 'unknown-asset-id' };
      await handleCreateThisStyle(asset);
      expect(navigate).toHaveBeenCalledWith('video', { prompt: '' });
    });
  });

  describe('handleViewPrompt', () => {
    it('shows a prompt modal for minimax source', async () => {
      const asset = { source: 'minimax', slug: 'luxury-perfume-commercial', title: 'Luxury perfume commercial' };
      await handleViewPrompt(asset);
      const modal = document.body.querySelector('.mdv-overlay');
      expect(modal).toBeTruthy();
      const titleEl = modal?.querySelector('h2');
      expect(titleEl?.textContent).toBe('Luxury perfume commercial');
      const promptEl = modal?.querySelector('pre');
      expect(promptEl?.textContent).toBe('Mocked prompt for luxury-perfume-commercial');
    });

    it('shows the media and loaded prompt in a single modal', async () => {
      const asset = {
        source: 'minimax',
        slug: 'luxury-perfume-commercial',
        title: 'Luxury perfume commercial',
        thumbnail: '/poster.jpg',
        videoSrc: '/clip.mp4',
      };
      await handleViewPrompt(asset);
      const overlays = document.body.querySelectorAll('.mdv-overlay');
      expect(overlays.length).toBe(1);
      const video = overlays[0].querySelector('video');
      expect(video?.getAttribute('src')).toBe('/clip.mp4');
      expect(overlays[0].querySelector('pre')?.textContent).toBe('Mocked prompt for luxury-perfume-commercial');
    });

    it('shows the inline prompt for academy assets that have one', async () => {
      const { navigate } = await import('../lib/router.js');
      const asset = { source: 'academy', id: 'academy:gripmount-ad2-problem-first', title: 'Grip', prompt: 'UGC commercial ad opening' };
      await handleViewPrompt(asset);
      expect(navigate).not.toHaveBeenCalled();
      expect(document.body.querySelector('.mdv-overlay pre')?.textContent).toBe('UGC commercial ad opening');
    });

    it('navigates to academy page for academy source', async () => {
      const { navigate } = await import('../lib/router.js');
      const asset = { source: 'academy', id: 'gripmount-ad2-problem-first' };
      await handleViewPrompt(asset);
      expect(navigate).toHaveBeenCalledWith('academy', { template: 'gripmount-ad2-problem-first' });
    });
  });
});

describe('createStyleLink auto-generate', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
    vi.clearAllMocks();
  });

  it('stages autoGenerate=false by default', async () => {
    const { createStyleLink } = await import('../components/landing/sections/minimax/ui.js');
    const demo = { slug: 'luxury-perfume-commercial', title: 'Luxury perfume commercial' };
    const link = createStyleLink(demo, { loadPrompt: vi.fn(async () => 'prompt') });
    document.body.appendChild(link);
    link.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    await new Promise(r => setTimeout(r, 500));
    const staged = (await import('../lib/studioPrefill.js')).peekStudioPrefill();
    expect(staged).toBeTruthy();
    expect(staged.autoGenerate).toBe(false);
  });

  it('stages autoGenerate=true when option is passed', async () => {
    const { createStyleLink } = await import('../components/landing/sections/minimax/ui.js');
    const demo = { slug: 'luxury-perfume-commercial', title: 'Luxury perfume commercial' };
    const link = createStyleLink(demo, { loadPrompt: vi.fn(async () => 'prompt'), autoGenerate: true });
    document.body.appendChild(link);
    
    link.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    await new Promise(r => setTimeout(r, 500));
    
    const staged = (await import('../lib/studioPrefill.js')).peekStudioPrefill();
    expect(staged).toBeTruthy();
    expect(staged.autoGenerate).toBe(true);
  });
});

describe('minimaxTemplates', () => {
  it('getAllMinimaxTemplates returns the mapped templates array', () => {
    const all = getAllMinimaxTemplates();
    expect(Array.isArray(all)).toBe(true);
    expect(all.length).toBeGreaterThan(0);
  });

  it('getMinimaxTemplateById returns a template by id', () => {
    const all = getAllMinimaxTemplates();
    const first = all[0];
    const found = getMinimaxTemplateById(first.id);
    expect(found).toBeDefined();
    expect(found.id).toBe(first.id);
  });

  it('getMinimaxTemplateById returns undefined for unknown id', () => {
    const found = getMinimaxTemplateById('does-not-exist');
    expect(found).toBeUndefined();
  });

  it('templates include expected fields', () => {
    const all = getAllMinimaxTemplates();
    const t = all[0];
    expect(t).toMatchObject({
      id: expect.any(String),
      name: expect.any(String),
      model: expect.any(String),
      category: expect.any(String),
      tags: expect.any(Array),
    });
  });
});

describe('academyStudioAdapters', () => {
  it('getAcademyCreateTarget returns route and params for a valid adapter', () => {
    const result = getAcademyCreateTarget('gripmount-ad2-problem-first');
    expect(result).toBeDefined();
    expect(result.route).toBe('commercial');
    expect(result.params.prompt).toBe('UGC commercial ad opening');
    expect(result.params.style).toBe('UGC');
    expect(result.params.aspect_ratio).toBe('9:16');
    expect(result.params.duration).toBe(15);
    expect(result.params['academy-template']).toBe('gripmount-ad2-problem-first');
  });

  it('getAcademyCreateTarget returns null for unknown id', () => {
    const result = getAcademyCreateTarget('unknown-asset-id');
    expect(result).toBeNull();
  });

  it('getAcademyAssetsForStudio returns assets for a studio', () => {
    const assets = getAcademyAssetsForStudio('commercial');
    expect(Array.isArray(assets)).toBe(true);
    expect(assets.length).toBeGreaterThan(0);
    assets.forEach((a) => expect(a.studio).toBe('commercial'));
  });

  it('getAcademyAssetsForStudio returns empty array for unknown studio', () => {
    const assets = getAcademyAssetsForStudio('nonexistent-studio');
    expect(Array.isArray(assets)).toBe(true);
    expect(assets.length).toBe(0);
  });
});

describe('exampleGalleryAssets', () => {
  it('getAllExampleAssets returns a combined array', () => {
    const all = getAllExampleAssets();
    expect(Array.isArray(all)).toBe(true);
    expect(all.length).toBeGreaterThan(0);
    const sources = new Set(all.map((a) => a.source));
    expect(sources.has('minimax')).toBe(true);
    expect(sources.has('academy')).toBe(true);
  });

  it('getAssetById returns an asset by id', () => {
    const all = getAllExampleAssets();
    const first = all[0];
    const found = getAssetById(first.id);
    expect(found).toBeDefined();
    expect(found.id).toBe(first.id);
  });

  it('getAssetById returns undefined for unknown id', () => {
    const found = getAssetById('does-not-exist');
    expect(found).toBeUndefined();
  });

  it('getAssetsForStudio filters by studio id', () => {
    const videoAssets = getAssetsForStudio('video');
    expect(Array.isArray(videoAssets)).toBe(true);
    videoAssets.forEach((a) => expect(a.studio).toBe('video'));
  });
});

describe('ExampleGallery', () => {
  it('returns a section wrapper with header and empty state when no assets match', () => {
    const el = ExampleGallery({ studioId: 'nonexistent', assets: [] });
    expect(el).toBeTruthy();
    expect(el.tagName).toBe('SECTION');
    expect(el.classList.contains('eg-section')).toBe(true);
    const title = el.querySelector('.eg-title');
    expect(title?.textContent).toBe('Example Gallery');
    const empty = el.querySelector('.eg-empty');
    expect(empty).toBeTruthy();
    expect(empty?.textContent).toContain('No examples yet');
  });

  it('renders cards up to maxCards in a grid', () => {
    const assets = [
      { studio: 'video', title: 'A', posterSrc: '/a.webp', category: 'Social', tags: ['social'] },
      { studio: 'video', title: 'B', posterSrc: '/b.webp', category: 'UGC', tags: ['ugc'] },
      { studio: 'video', title: 'C', posterSrc: '/c.webp', category: 'Cinema', tags: ['cinema'] },
    ];
    const el = ExampleGallery({ studioId: 'video', assets, maxCards: 2 });
    expect(el).toBeTruthy();
    const cards = el.querySelectorAll('.eg-card');
    expect(cards.length).toBe(2);
  });

  it('applies studio filter (studio or studioId)', () => {
    const assets = [
      { studio: 'video', title: 'A', posterSrc: '/a.webp', category: 'Social', tags: ['social'] },
      { studioId: 'cinema', title: 'B', posterSrc: '/b.webp', category: 'Cinema', tags: ['cinema'] },
    ];
    const el = ExampleGallery({ studioId: 'cinema', assets });
    const cards = el.querySelectorAll('.eg-card');
    expect(cards.length).toBe(1);
  });

  it('renders action buttons on each card', () => {
    const assets = [
      { studio: 'video', title: 'A', posterSrc: '/a.webp', category: 'Social', tags: ['social'] },
    ];
    const el = ExampleGallery({ studioId: 'video', assets });
    const viewBtn = el.querySelector('.eg-btn-view');
    expect(viewBtn).toBeTruthy();
    expect(viewBtn.textContent).toBe('View Prompt');
    const createBtn = el.querySelector('.eg-btn-create');
    expect(createBtn).toBeTruthy();
    expect(createBtn.textContent).toBe('Create This Style');
  });

  it('includes a count badge in the header', () => {
    const assets = [
      { studio: 'video', title: 'A', posterSrc: '/a.webp', category: 'Social', tags: ['social'] },
    ];
    const el = ExampleGallery({ studioId: 'video', assets });
    const count = el.querySelector('.eg-count');
    expect(count).toBeTruthy();
    expect(count.textContent).toBe('1 example');
  });

  it('renders filter chips for unique tags', () => {
    const assets = [
      { studio: 'video', title: 'A', posterSrc: '/a.webp', category: 'Social', tags: ['ugc', 'social'] },
      { studio: 'video', title: 'B', posterSrc: '/b.webp', category: 'Cinema', tags: ['cinema', 'ugc'] },
    ];
    const el = ExampleGallery({ studioId: 'video', assets });
    const chips = el.querySelectorAll('.eg-filter-chip');
    expect(chips.length).toBeGreaterThan(1);
    const labels = Array.from(chips).map((c) => c.textContent);
    expect(labels).toContain('All');
  });

  it('filters cards when a tag chip is clicked', () => {
    const assets = [
      { studio: 'video', title: 'A', posterSrc: '/a.webp', category: 'Social', tags: ['ugc', 'social'] },
      { studio: 'video', title: 'B', posterSrc: '/b.webp', category: 'Cinema', tags: ['cinema', 'ugc'] },
    ];
    const el = ExampleGallery({ studioId: 'video', assets });
    const ugcChip = Array.from(el.querySelectorAll('.eg-filter-chip')).find((c) => c.textContent === 'ugc');
    expect(ugcChip).toBeTruthy();
    ugcChip.click();
    const cards = el.querySelectorAll('.eg-card');
    expect(cards.length).toBe(2);
  });

  describe('show all', () => {
    const make = (n) => Array.from({ length: n }, (_, i) => ({
      studio: 'video', id: `v${i}`, title: `Clip ${i}`, posterSrc: `/${i}.webp`,
      category: i % 2 ? 'Cinema' : 'Social', tags: [i >= 30 ? 'late' : 'early'],
    }));

    it('shows maxCards first, counts every demo, and offers "Show all"', () => {
      const el = ExampleGallery({ studioId: 'video', assets: make(40), maxCards: 28 });
      expect(el.querySelectorAll('.eg-card').length).toBe(28);
      expect(el.querySelector('.eg-count').textContent).toBe('40 examples');
      const btn = el.querySelector('.eg-show-more');
      expect(btn.hidden).toBe(false);
      expect(btn.textContent).toBe('Show all 40 examples');
    });

    it('reveals every demo on "Show all" and collapses on "Show less"', () => {
      const el = ExampleGallery({ studioId: 'video', assets: make(40), maxCards: 28 });
      const btn = el.querySelector('.eg-show-more');
      btn.click();
      expect(el.querySelectorAll('.eg-card').length).toBe(40);
      expect(btn.textContent).toBe('Show less');
      btn.click();
      expect(el.querySelectorAll('.eg-card').length).toBe(28);
    });

    it('has no "Show all" button when everything already fits', () => {
      const el = ExampleGallery({ studioId: 'video', assets: make(10), maxCards: 28 });
      expect(el.querySelector('.eg-show-more').hidden).toBe(true);
    });

    it('chips filter the whole list, including demos past the first page', () => {
      const el = ExampleGallery({ studioId: 'video', assets: make(40), maxCards: 28 });
      const chip = Array.from(el.querySelectorAll('.eg-filter-chip')).find((c) => c.textContent === 'late');
      expect(chip).toBeTruthy();
      chip.click();
      expect(el.querySelectorAll('.eg-card').length).toBe(10);
    });
  });

  it('renders tags on each card', () => {
    const assets = [
      { studio: 'video', title: 'A', posterSrc: '/a.webp', category: 'Social', tags: ['ugc', 'social'] },
    ];
    const el = ExampleGallery({ studioId: 'video', assets });
    const tagEls = el.querySelectorAll('.eg-tag');
    expect(tagEls.length).toBeGreaterThan(0);
  });
});
