// @vitest-environment jsdom
import { describe, it, expect, beforeEach, vi } from 'vitest';
import fs from 'node:fs';

const muapiMock = vi.hoisted(() => ({
  text: vi.fn(),
  image: vi.fn(async () => 'https://img/new.png'),
  imageEdit: vi.fn(async () => 'https://img/edit.png'),
  imageEdit2: vi.fn(async () => 'https://img/photo.png'),
  uploadBrandAsset: vi.fn(async () => 'https://img/uploaded.png'),
}));
vi.mock('../lib/muapi.js', () => ({ muapi: muapiMock }));

const BRAND = {
  id: 'b1', brandName: 'Beta Co', industry: 'y', logoUrl: 'https://x/logo.png', fonts: ['Poppins'],
  toneOfVoice: ['bold'], brandPersonality: ['fun'], primaryColors: ['#112233'], secondaryColors: ['#445566'], imageryStyle: 'cinematic', layoutStyle: 'modern',
};

beforeEach(() => {
  localStorage.clear();
  vi.clearAllMocks();
  localStorage.setItem('brand_dna_list', JSON.stringify([BRAND]));
});

describe('Photo Studio presets', () => {
  it('has 6 categories × 5 styles = 30 presets, each with an aspect and prompt', async () => {
    const { PHOTO_CATEGORIES, ALL_PHOTO_PRESETS } = await import('../lib/photoStudio.js');
    expect(PHOTO_CATEGORIES).toHaveLength(6);
    PHOTO_CATEGORIES.forEach((c) => expect(c.styles).toHaveLength(5));
    expect(ALL_PHOTO_PRESETS).toHaveLength(30);
    ALL_PHOTO_PRESETS.forEach(({ style }) => {
      expect(style.prompt.length).toBeGreaterThan(20);
      expect(['1:1', '4:5', '16:9']).toContain(style.aspect);
    });
  });
  it('builds a brand-aware prompt and sends the product + logo as references at the preset aspect', async () => {
    const { generateProductPhoto } = await import('../lib/photoStudio.js');
    const r = await generateProductPhoto({ productImageUrl: 'https://x/p.png', logoUrl: 'https://x/logo.png', brand: BRAND, category: 'home', style: 'scandi_living', direction: 'plus a mug' });
    const [prompt, refs, opts] = muapiMock.imageEdit2.mock.calls[0];
    expect(refs).toEqual(['https://x/p.png', 'https://x/logo.png']);
    expect(opts.aspectRatio).toBe('16:9');
    expect(prompt).toContain('#112233');
    expect(prompt).toContain('Brand imagery style: cinematic');
    expect(prompt).toContain('plus a mug');
    expect(r).toMatchObject({ aspect: '16:9', categoryId: 'home', styleId: 'scandi_living' });
  });
  it('the page has 6 category tabs and every one of the 30 presets is reachable', async () => {
    window.history.replaceState({}, '', '/?brandId=b1#/x');
    const { PhotoStudioPage } = await import('../components/PhotoStudioPage.js');
    const el = PhotoStudioPage();
    expect(el.querySelectorAll('[data-photo-category]')).toHaveLength(6);
    const seen = new Set();
    for (const tab of [...el.querySelectorAll('[data-photo-category]')]) {
      tab.click();
      el.querySelectorAll('[data-photo-preset]').forEach((b) => seen.add(b.dataset.photoPreset));
    }
    expect(seen.size).toBe(30);
  });
});

describe('asset generation', () => {
  const concept = { index: 2, title: 'T', theme: 'th', key_message: 'km', hook: 'h', cta: 'Go', tone_notes: 'tn', visual_direction: 'vd' };
  it('passes the brand logo (not the prompt text) as the reference image', async () => {
    muapiMock.text.mockResolvedValue('{"headline":"One two three","body":"b","cta":"Shop now please ok"}');
    const { generateAssetForConcept } = await import('../lib/campaignGenerator.js');
    const asset = await generateAssetForConcept(BRAND, concept, 'instagram-feed');
    const [prompt, refs, aspect] = muapiMock.imageEdit.mock.calls[0];
    expect(refs).toEqual(['https://x/logo.png']);
    expect(prompt).toContain('NO text');
    expect(prompt).toContain('#112233');
    expect(aspect).toBe('1:1');
    expect(asset.cta.split(' ').length).toBeLessThanOrEqual(3); // word cap
    expect(asset.variants).toEqual({ conceptIndex: 2, platformId: 'instagram-feed' });
    expect(asset.layout.headline.text).toBe('One two three');
  });
  it('uses text-to-image when the brand has no logo', async () => {
    muapiMock.text.mockResolvedValue('{"headline":"h","body":"b","cta":"c"}');
    const { generateAssetForConcept } = await import('../lib/campaignGenerator.js');
    await generateAssetForConcept({ ...BRAND, logoUrl: null }, concept, 'instagram-story');
    expect(muapiMock.imageEdit).not.toHaveBeenCalled();
    expect(muapiMock.image).toHaveBeenCalledWith(expect.any(String), '9:16');
  });
  it('generates exactly 4 concepts max', async () => {
    muapiMock.text.mockResolvedValue(JSON.stringify({ concepts: Array.from({ length: 6 }, (_, i) => ({ title: `c${i}` })) }));
    const { generateCampaignConcepts } = await import('../lib/campaignGenerator.js');
    expect(await generateCampaignConcepts(BRAND, 'sales')).toHaveLength(4);
  });
});

describe('canvas editor', () => {
  const seedAsset = () => {
    localStorage.setItem('brand_campaigns', JSON.stringify([{ id: 'c1', brandId: 'b1', concepts: [{ title: 'T', visual_direction: 'vd' }] }]));
    localStorage.setItem('brand_assets', JSON.stringify([{ id: 'a1', campaignId: 'c1', platform: 'instagram-feed', headline: 'Hello', body: 'World', cta: 'Go', imageUrl: 'https://img/old.png', variants: { conceptIndex: 0, platformId: 'instagram-feed' } }]));
    window.history.replaceState({}, '', '/?id=a1#/asset-edit');
  };
  const mount = async () => (await import('../components/AssetCanvasEditor.js')).AssetCanvasEditor();

  it('shows a not-found state for an unknown asset', async () => {
    window.history.replaceState({}, '', '/?id=nope#/asset-edit');
    expect((await mount()).textContent).toContain('Asset not found');
  });
  it('loads the saved asset onto the canvas with a 9-position grid', async () => {
    seedAsset();
    const el = await mount();
    expect(el.querySelector('[data-block="headline"]').textContent).toBe('Hello');
    expect(el.querySelectorAll('[data-choice^="top-"],[data-choice^="middle-"],[data-choice^="bottom-"]')).toHaveLength(9);
  });
  it('moves a block, then saves layout + text back to the asset', async () => {
    seedAsset();
    const el = await mount();
    el.querySelector('[data-choice="top-right"]').click();
    el.querySelector('textarea').value = 'Edited';
    el.querySelector('textarea').dispatchEvent(new Event('input'));
    el.querySelector('[data-action="save"]').click();
    const saved = JSON.parse(localStorage.getItem('brand_assets'))[0];
    expect(saved.headline).toBe('Edited');
    expect(saved.layout.headline.position).toBe('top-right');
  });
  it('"Clean background" regenerates a text-free image with the logo reference', async () => {
    seedAsset();
    const el = await mount();
    el.querySelector('[data-action="clean-background"]').click();
    await vi.waitFor(() => expect(muapiMock.imageEdit).toHaveBeenCalled());
    expect(muapiMock.imageEdit.mock.calls[0][0]).toContain('NO text');
    await vi.waitFor(() => expect(el.querySelector('#asset-canvas img').getAttribute('src')).toBe('https://img/edit.png'));
  });
});

describe('campaign persistence', () => {
  it('the wizard saves the campaign; the campaign page saves each asset and links to the editor', () => {
    expect(fs.readFileSync('src/components/CampaignWizard.js', 'utf8')).toContain('saveCampaign({');
    const page = fs.readFileSync('src/components/CampaignPage.js', 'utf8');
    expect(page).toContain('saveAsset(asset)');
    expect(page).toContain("spaLink('asset-edit'");
  });
});

describe('scrape client + DNA editor safety', () => {
  it('scrapeSite posts to same-origin /api/scrape, never VITE_BACKEND_URL', async () => {
    vi.stubEnv('VITE_BACKEND_URL', 'https://render.example');
    const fetchMock = vi.fn(async () => ({ ok: true, json: async () => ({ ok: true, data: { title: 'T', bodyText: 'B', screenshot: 'abc', logoCandidates: ['https://x/logo.png'] } }) }));
    vi.stubGlobal('fetch', fetchMock);
    const { scrapeSite } = await import('../lib/brandAnalyzer.js');
    const site = await scrapeSite('https://acme.test');
    expect(fetchMock.mock.calls[0][0]).toBe('/api/scrape');
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({ url: 'https://acme.test' });
    expect(site).toMatchObject({ title: 'T', screenshot: 'abc', logoCandidates: ['https://x/logo.png'] });
    vi.unstubAllGlobals(); vi.unstubAllEnvs();
  });
  it('falls back to an empty scrape (and the model infers from the domain) when the endpoint fails', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: false, status: 400, json: async () => ({ ok: false, error: 'blocked' }) })));
    const { scrapeSite } = await import('../lib/brandAnalyzer.js');
    const site = await scrapeSite('http://169.254.169.254/');
    expect(site.title).toBe('');
    expect(site.screenshot).toBeNull();
    vi.unstubAllGlobals();
  });
  it('the DNA editor renders scraped brand names as text, not HTML', async () => {
    localStorage.setItem('brand_dna_list', JSON.stringify([{ ...BRAND, brandName: '<img src=x onerror="window.__xss=1">Evil', industry: '<b>x</b>' }]));
    window.history.replaceState({}, '', '/?id=b1#/brand-dna');
    const { BrandDnaEditor } = await import('../components/BrandDnaEditor.js');
    const el = BrandDnaEditor();
    expect(el.querySelector('[data-brand-title]').textContent).toBe('<img src=x onerror="window.__xss=1">Evil');
    expect(el.querySelector('[data-brand-title] img')).toBeNull();
    expect(el.querySelector('[data-brand-industry] b')).toBeNull();
  });
  it('the DNA editor edits whole palettes and lists past campaigns', async () => {
    localStorage.setItem('brand_campaigns', JSON.stringify([{ id: 'c1', brandId: 'b1', goal: 'sales', concepts: [{}, {}], createdAt: '2026-01-01T00:00:00Z' }]));
    window.history.replaceState({}, '', '/?id=b1#/brand-dna');
    const { BrandDnaEditor } = await import('../components/BrandDnaEditor.js');
    const el = BrandDnaEditor();
    const before = el.querySelectorAll('[data-palette="primary"] [data-swatch]').length;
    const draft = el.querySelector('[data-add-color="primary"]');
    draft.value = '3366FF';
    el.querySelector('[data-add-color-button="primary"]').click();
    expect(el.querySelectorAll('[data-palette="primary"] [data-swatch]').length).toBe(before + 1);
    expect(el.querySelectorAll('[data-campaign-id]')).toHaveLength(1);
  });
});

describe('MuAPI failure handling (found by the real-API run)', () => {
  it('only raster logos are sent as edit references', async () => {
    const { isUsableImageRef, usableImageRefs } = await import('../lib/imageRefs.js');
    expect(isUsableImageRef('https://cdn.x/logo.png')).toBe(true);
    expect(isUsableImageRef('https://cdn.x/logo.JPG?v=2')).toBe(true);
    expect(isUsableImageRef('https://cdn.x/logo')).toBe(true);
    for (const bad of ['https://cdn.x/logo.svg', 'https://cdn.x/logo.svg?v=1', 'https://x/favicon.ico', 'https://x/a.gif', 'data:image/svg+xml;base64,AAA', '', null]) expect(isUsableImageRef(bad)).toBe(false);
    expect(usableImageRefs(['https://a/b.png', 'https://a/b.svg'])).toEqual(['https://a/b.png']);
  });
  it('an SVG logo means text-to-image, and a rejected reference falls back to it', async () => {
    muapiMock.text.mockResolvedValue('{"headline":"h","body":"b","cta":"c"}');
    const { generateAssetForConcept } = await import('../lib/campaignGenerator.js');
    await generateAssetForConcept({ ...BRAND, logoUrl: 'https://x/logo.svg' }, { index: 0 }, 'instagram-feed');
    expect(muapiMock.imageEdit).not.toHaveBeenCalled();
    expect(muapiMock.image).toHaveBeenCalledTimes(1);
    vi.clearAllMocks(); muapiMock.text.mockResolvedValue('{"headline":"h","body":"b","cta":"c"}');
    muapiMock.imageEdit.mockRejectedValueOnce(new Error('Generation failed: The file format is not supported'));
    const asset = await generateAssetForConcept(BRAND, { index: 0 }, 'instagram-feed');
    expect(muapiMock.image).toHaveBeenCalledTimes(1);
    expect(asset.imageUrl).toBe('https://img/new.png');
  });
});

describe('image helpers never return an empty URL', () => {
  it('image() and imageEdit() throw when MuAPI returns no media URL', async () => {
    vi.resetModules(); vi.doUnmock('../lib/muapi.js');
    const { MuapiClient } = await import('../lib/muapi.js');
    const c = new MuapiClient();
    c._runPrediction = vi.fn(async () => ({ status: 'completed' }));
    await expect(c.image('p')).rejects.toThrow('No image URL');
    await expect(c.imageEdit('p', ['https://x/a.png'])).rejects.toThrow('No image URL');
  });
});
