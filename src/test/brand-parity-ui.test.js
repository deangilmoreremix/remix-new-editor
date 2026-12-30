// @vitest-environment jsdom
import { describe, it, expect, beforeEach, vi } from 'vitest';

const muapiMock = vi.hoisted(() => ({
  text: vi.fn(), vision: vi.fn(), image: vi.fn(async () => 'https://img/new.png'), imageEdit: vi.fn(async () => 'https://img/edit.png'),
  imageEdit2: vi.fn(async () => 'https://img/photo.png'), videoI2V: vi.fn(async () => 'https://vid/out.mp4'), generateI2V: vi.fn(),
  uploadBrandAsset: vi.fn(async () => 'https://img/uploaded.png'),
}));
vi.mock('../lib/muapi.js', () => ({ muapi: muapiMock, MuapiClient: class {} }));

const BRAND = { id: 'b1', brandName: 'Acme', url: 'https://acme.test', industry: 'x', logoUrl: 'https://x/logo.png', fonts: ['Poppins', '-apple-system', 'system-ui', ''], primaryColors: ['#112233'], secondaryColors: ['#445566'], toneOfVoice: ['bold'], brandPersonality: [], keyMessages: ['Same', 'Same'], screenshotUrl: 'https://img/shot.png' };
const at = (search) => window.history.replaceState({}, '', `/${search}#/x`);
const type = (el, value) => { el.value = value; el.dispatchEvent(new Event('input')); };

beforeEach(() => {
  localStorage.clear(); sessionStorage.clear(); vi.clearAllMocks(); at('?brandId=b1');
  localStorage.setItem('brand_dna_list', JSON.stringify([BRAND]));
});

describe('helpers', () => {
  it('normalizeHex accepts #rrggbb, rrggbb and #rgb (lowercased) and rejects the rest', async () => {
    const { normalizeHex } = await import('../lib/brandUiHelpers.js');
    expect(normalizeHex('#3366FF')).toBe('#3366ff');
    expect(normalizeHex('3366ff')).toBe('#3366ff');
    expect(normalizeHex('#F0a')).toBe('#ff00aa');
    for (const bad of ['', '#', '#12', '#12345', 'red', '#gggggg', null, undefined]) expect(normalizeHex(bad)).toBeNull();
  });
  it('chips trim and ignore empty/duplicates; key messages allow duplicates; swatches ignore duplicates and invalid', async () => {
    const { addChip, addMessage, addSwatch } = await import('../lib/brandUiHelpers.js');
    expect(addChip(['a'], '  b ')).toEqual(['a', 'b']);
    expect(addChip(['a'], 'a')).toEqual(['a']);
    expect(addChip(['a'], '   ')).toEqual(['a']);
    expect(addMessage(['a'], ' a ')).toEqual(['a', 'a']);
    expect(addMessage(['a'], '')).toEqual(['a']);
    expect(addSwatch(['#ff0000'], 'F00')).toEqual(['#ff0000']);
    expect(addSwatch([], 'nope')).toEqual([]);
    expect(addSwatch([], '0f0')).toEqual(['#00ff00']);
  });
  it('runPool never runs more than `limit` at once, starts the next as soon as a slot frees, and isolates failures', async () => {
    const { runPool } = await import('../lib/brandUiHelpers.js');
    let live = 0; let peak = 0;
    const res = await runPool([1, 2, 3, 4, 5, 6, 7], 3, async (n) => {
      live += 1; peak = Math.max(peak, live);
      await new Promise((r) => setTimeout(r, n === 1 ? 20 : 2));
      live -= 1;
      if (n === 4) throw new Error('four');
      return n * 2;
    });
    expect(peak).toBe(3);
    expect(res.map((r) => r.status)).toEqual(['fulfilled', 'fulfilled', 'fulfilled', 'rejected', 'fulfilled', 'fulfilled', 'fulfilled']);
    expect(res[2].value).toBe(6);
  });
  it('shortError trims the prefix and truncates; groupAssetsByConcept defaults to concept 0', async () => {
    const { shortError, groupAssetsByConcept } = await import('../lib/brandUiHelpers.js');
    expect(shortError(new Error('x'.repeat(200)), 80)).toHaveLength(80);
    expect(shortError('Error: boom')).toBe('boom');
    const g = groupAssetsByConcept([{ id: 1, variants: { conceptIndex: 2 } }, { id: 2 }, { id: 3, variants: { conceptIndex: 'zz' } }, { id: 4, variants: { conceptIndex: -1 } }]);
    expect(g.get(2).map((a) => a.id)).toEqual([1]);
    expect(g.get(0).map((a) => a.id)).toEqual([2, 3, 4]);
  });
  it('defaultPlatformSelection falls back to all 8 platforms', async () => {
    const { defaultPlatformSelection } = await import('../lib/platforms.js');
    expect(defaultPlatformSelection(['linkedin'])).toEqual(['linkedin']);
    expect(defaultPlatformSelection(['google_ad'])).toHaveLength(8);
    expect(defaultPlatformSelection(undefined)).toHaveLength(8);
  });
  it('fontOptions: brand fonts first (not empty / "-…" / system-ui), then the six system fonts', async () => {
    const { fontOptions } = await import('../components/AssetCanvasEditor.js');
    const opts = fontOptions(BRAND.fonts);
    expect(opts[0]).toEqual({ value: 'Poppins, system-ui, sans-serif', label: 'Poppins (brand)' });
    expect(opts.map((o) => o.label)).toEqual(['Poppins (brand)', 'System Sans', 'System Serif', 'System Mono', 'Inter', 'Helvetica', 'Georgia']);
    expect(opts.find((o) => o.label === 'System Mono').value).toBe('ui-monospace, SFMono-Regular, Menlo, Monaco, monospace');
    expect(opts.find((o) => o.label === 'System Serif').value).toBe("ui-serif, Georgia, Cambria, 'Times New Roman', serif");
  });
});

describe('Brand Studio home', () => {
  it('has Analyze, a Photo Studio → and an Animate → link, and a disabled button until a URL is typed', async () => {
    const { BrandStudio } = await import('../components/BrandStudio.js');
    const el = BrandStudio();
    const submit = el.querySelector('button[type="submit"]');
    expect(submit.textContent).toBe('Analyze');
    expect(submit.disabled).toBe(true);
    const links = [...el.querySelectorAll('form a')].map((a) => a.textContent);
    expect(links).toEqual(['Photo Studio →', 'Animate →']);
  });
});

describe('Brand DNA editor', () => {
  const mount = async () => { at('?id=b1'); return (await import('../components/BrandDnaEditor.js')).BrandDnaEditor(); };
  it('chip editors: Enter adds (trimmed), empty and duplicates are ignored, × removes, empty state shown', async () => {
    const el = await mount();
    const tone = el.querySelector('[data-chips="toneOfVoice"]');
    const input = tone.querySelector('input');
    expect(input.placeholder).toBe('Add and press Enter');
    expect(el.querySelector('[data-chips="brandPersonality"]').textContent).toContain('None yet — add below.');
    type(input, '  calm ');
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    type(input, 'calm'); input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    type(input, '  '); input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    expect([...tone.querySelectorAll('[data-chip]')].map((c) => c.textContent.replace('×', ''))).toEqual(['bold', 'calm']);
    tone.querySelector('button[aria-label="Remove bold"]').click();
    expect(tone.querySelectorAll('[data-chip]')).toHaveLength(1);
    expect(el.querySelector('[data-chips="fonts"]').textContent).toContain('Detected fonts');
  });
  it('key messages are editable lines, duplicates allowed, removable', async () => {
    const el = await mount();
    const rows = () => [...el.querySelectorAll('[data-message] input')];
    expect(rows().map((r) => r.value)).toEqual(['Same', 'Same']);
    type(rows()[0], 'Edited');
    const add = el.querySelector('[data-section="key messages"] input[placeholder="Add a key message"]');
    type(add, 'Same'); add.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    expect(rows().map((r) => r.value)).toEqual(['Edited', 'Same', 'Same']);
    el.querySelector('button[aria-label="Remove message"]').click();
    expect(rows()).toHaveLength(2);
  });
  it('palette: add accepts rrggbb / #rgb (lowercased), ignores invalid and duplicates, edits in place, removes', async () => {
    const el = await mount();
    const pal = el.querySelector('[data-palette="primary"]');
    const text = pal.querySelector('[data-add-color="primary"]');
    const btn = pal.querySelector('[data-add-color-button="primary"]');
    expect(text.value).toBe('#');
    expect(text.placeholder).toBe('#3366ff');
    for (const v of ['3366FF', '#F0A', 'xyz', '#336']) { text.value = v; btn.click(); expect(text.value).toBe('#'); }
    const hexes = () => [...pal.querySelectorAll('[data-swatch] span')].map((s) => s.textContent);
    expect(hexes()).toEqual(['#112233', '#3366ff', '#ff00aa', '#333366']);
    const picker = pal.querySelector('[data-swatch] input[type="color"]');
    picker.value = '#ABCDEF'; picker.dispatchEvent(new Event('input'));
    expect(hexes()[0]).toBe('#abcdef');
    pal.querySelector('button[aria-label="Remove #abcdef"]').click();
    expect(hexes()).toHaveLength(3);
    expect(el.querySelector('[data-palette="secondary"]')).toBeTruthy();
  });
  it('bottom bar: hint, then Saved after a save, with logo URL empty stored as null and screenshot untouched', async () => {
    const el = await mount();
    const status = el.querySelector('[data-dna-status]');
    expect(status.textContent).toBe('Edit any field, then save.');
    type(el.querySelector('[data-field="logoUrl"]'), '   ');
    const save = el.querySelector('[data-action="save"]');
    expect(save.textContent).toBe('Save DNA');
    save.click();
    expect(status.textContent).toBe('Saved');
    const stored = JSON.parse(localStorage.getItem('brand_dna_list'))[0];
    expect(stored.logoUrl).toBeNull();
    expect(stored.screenshotUrl).toBe('https://img/shot.png');
    type(el.querySelector('[data-field="tagline"]'), 'x');
    expect(status.textContent).toBe('Edit any field, then save.');
    const links = [...el.querySelectorAll('a')].map((a) => a.textContent);
    expect(links).toEqual(expect.arrayContaining(['← New', 'Photo Studio →', 'Generate campaign →']));
    expect(el.querySelector('img[alt="site"]')).toBeTruthy();
    expect(el.querySelector('img[alt="logo"]')).toBeTruthy();
  });
  it('Past campaigns: the last 10, newest first, with goal label, " — direction" and date', async () => {
    const campaigns = Array.from({ length: 12 }, (_, i) => ({ id: `c${i}`, brandId: 'b1', goal: 'sales', direction: i === 11 ? 'summer' : null, concepts: [], createdAt: new Date(2026, 0, i + 1).toISOString() }));
    localStorage.setItem('brand_campaigns', JSON.stringify(campaigns));
    const el = await mount();
    const rows = [...el.querySelectorAll('[data-campaign-id]')];
    expect(rows).toHaveLength(10);
    expect(rows[0].dataset.campaignId).toBe('c11');
    expect(rows[0].textContent).toContain('Direct sales — summer');
    expect(rows[1].textContent).toContain('Direct sales');
    expect(rows[1].textContent).not.toContain('—');
  });
});

describe('Photo Studio: multi-select and batch', () => {
  const mount = async () => (await import('../components/PhotoStudioPage.js')).PhotoStudioPage();
  const tab = (el, id) => el.querySelector(`[data-photo-category="${id}"]`).click();
  const card = (el, key) => el.querySelector(`[data-photo-preset="${key}"]`);
  const upload = async (el) => {
    // The upload picker is shared UI; set the product the way its onSelect does.
    const { createUploadPicker } = await import('../components/UploadPicker.js');
    return createUploadPicker;
  };

  it('nothing is preselected; cards show label, prompt and uppercase aspect; selection persists across tabs', async () => {
    const el = await mount();
    const gen = el.querySelector('[data-action="generate-shots"]');
    expect(gen.textContent).toBe('Upload a product first');
    expect(gen.disabled).toBe(true);
    expect(el.querySelectorAll('[data-photo-preset][aria-pressed="true"]')).toHaveLength(0);
    const first = card(el, 'general/studio_white');
    expect(first.textContent).toContain('Studio white');
    expect(first.textContent).toContain('1:1');
    expect(first.textContent).toContain('Clean white seamless studio background');
    first.click();
    tab(el, 'beauty');
    card(el, 'beauty/soft_pastel').click();
    tab(el, 'general');
    expect(card(el, 'general/studio_white').getAttribute('aria-pressed')).toBe('true');
    tab(el, 'beauty');
    expect(card(el, 'beauty/soft_pastel').getAttribute('aria-pressed')).toBe('true');
    expect(card(el, 'beauty/soft_pastel').textContent).toContain('4:5');
  });
  it('has resolution 1k/2k/4k (2k default) and the upstream direction placeholder', async () => {
    const { DIRECTION_PLACEHOLDER } = await import('../components/PhotoStudioPage.js');
    const el = await mount();
    const on = [...el.querySelectorAll('[data-resolution]')].filter((b) => b.getAttribute('aria-pressed') === 'true').map((b) => b.dataset.resolution);
    expect(on).toEqual(['2k']);
    expect([...el.querySelectorAll('[data-resolution]')].map((b) => b.textContent)).toEqual(['1k', '2k', '4k']);
    expect(el.querySelector('textarea').placeholder).toBe(DIRECTION_PLACEHOLDER);
    expect(el.textContent).toContain('Product photography');
  });
  it('generates the batch with concurrency 2, shows rendering… cards, per-card errors, then clears the selection', async () => {
    // Give the page a product image through the upload picker's onSelect.
    vi.resetModules();
    vi.doMock('../components/UploadPicker.js', () => ({
      createUploadPicker: (opts) => {
        const trigger = document.createElement('button');
        trigger.dataset.fakePick = '';
        trigger.onclick = () => opts.onSelect({ url: 'https://img/product.png' });
        return { trigger, panel: document.createElement('div') };
      },
    }));
    localStorage.setItem('brand_dna_list', JSON.stringify([{ ...BRAND, logoUrl: null }])); // no logo: a failed shot is not retried
    let live = 0; let peak = 0; let calls = 0;
    muapiMock.imageEdit2.mockImplementation(async () => {
      live += 1; peak = Math.max(peak, live); calls += 1;
      const n = calls;
      await new Promise((r) => setTimeout(r, 10));
      live -= 1;
      if (n === 2) throw new Error('E'.repeat(150));
      return `https://img/shot${n}.png`;
    });
    const { PhotoStudioPage } = await import('../components/PhotoStudioPage.js');
    const el = PhotoStudioPage();
    el.querySelector('[data-fake-pick]').click();
    const gen = el.querySelector('[data-action="generate-shots"]');
    expect(gen.textContent).toBe('Generate shots');
    expect(gen.disabled).toBe(true);
    ['general/studio_white', 'general/dark_dramatic', 'general/paper_set'].forEach((k) => card(el, k).click());
    expect(gen.textContent).toBe('Generate 3 shots');
    card(el, 'general/paper_set').click();
    expect(gen.textContent).toBe('Generate 2 shots');
    card(el, 'general/paper_set').click();
    gen.click();
    expect(gen.textContent).toBe('Generating…');
    expect(el.querySelectorAll('[data-photoshoot-id]')).toHaveLength(3);
    expect(el.textContent).toContain('rendering…');
    await vi.waitFor(() => expect(gen.textContent).not.toBe('Generating…'));
    expect(peak).toBe(2);
    expect(el.querySelectorAll('[data-photoshoot-id]')).toHaveLength(3);
    expect([...el.querySelectorAll('[data-photoshoot-id] .text-red-400')].some((e) => e.textContent.length === 100)).toBe(true);
    expect(el.querySelectorAll('[data-photo-preset][aria-pressed="true"]')).toHaveLength(0); // selection cleared
    expect(gen.textContent).toBe('Generate shots');
    const saved = JSON.parse(localStorage.getItem('brand_photoshoots'));
    expect(saved).toHaveLength(2);
    expect(saved.every((s) => s.brandId === 'b1')).toBe(true);
    vi.doUnmock('../components/UploadPicker.js');
    vi.resetModules();
  });
});

describe('Asset editor', () => {
  const seed = (extra = {}) => {
    localStorage.setItem('brand_campaigns', JSON.stringify([{ id: 'c1', brandId: 'b1', concepts: [{ title: 'T' }] }]));
    localStorage.setItem('brand_assets', JSON.stringify([{ id: 'a1', campaignId: 'c1', platform: 'instagram-feed', headline: 'Hello', body: 'World', cta: 'Go', imageUrl: 'https://img/old.png', variants: { conceptIndex: 0, platformId: 'instagram-feed' }, ...extra }]));
    at('?id=a1');
  };
  const mount = async () => (await import('../components/AssetCanvasEditor.js')).AssetCanvasEditor();

  it('swap image persists the new picture immediately; Animate → links /animate with the asset', async () => {
    seed();
    const el = await mount();
    el.querySelector('[data-action="swap-image"]').click();
    expect(el.querySelector('[data-action="swap-image"]').textContent).toBe('Regenerating…');
    expect(el.querySelector('[data-action="clean-background"]').disabled).toBe(true);
    expect(el.querySelector('[data-action="upload-image"]').disabled).toBe(true);
    await vi.waitFor(() => expect(JSON.parse(localStorage.getItem('brand_assets'))[0].imageUrl).toBe('https://img/edit.png'));
    expect(JSON.parse(localStorage.getItem('brand_assets'))[0].headline).toBe('Hello'); // text is untouched until Save
    await vi.waitFor(() => expect(el.querySelector('[data-action="swap-image"]').disabled).toBe(false));
    expect(el.querySelector('[data-action="clean-background"]').title).toBe('Generate a clean background with no baked-in text');
    const href = new URL(el.querySelector('[data-action="animate"]').getAttribute('href'), 'http://x');
    expect(href.pathname).toBe('/animate');
    expect(Object.fromEntries(href.searchParams)).toMatchObject({ image: 'https://img/edit.png', sourceType: 'asset', sourceId: 'a1' });
  });
  it('no Animate → without an image; blocks without a background get a readable shadow; stacked order is headline, body, CTA', async () => {
    seed({ imageUrl: '' });
    const el = await mount();
    expect(el.querySelector('[data-action="animate"]')).toBeNull();
    const cell = el.querySelector('[data-block="headline"]').parentElement;
    expect([...cell.children].map((c) => c.dataset.block)).toEqual(['headline', 'body', 'cta']);
    // jsdom's CSS parser drops text-shadow, so check the rule in the source: only blocks with no background get it.
    expect((await import('node:fs')).readFileSync('src/components/AssetCanvasEditor.js', 'utf8')).toMatch(/b\.bg \? '' : 'text-shadow:/);
  });
  it('the font select shows the current value even when no option matches', async () => {
    seed({ layout: { headline: { text: 'Hello', position: 'bottom-left', size: 'huge', color: '#fff', fontFamily: 'ui-sans-serif, system-ui, sans-serif', align: 'left', bg: null }, body: { text: '', position: 'bottom-left', size: 'small', color: '#fff', fontFamily: 'Georgia, serif', align: 'left', bg: null }, cta: { text: '', position: 'bottom-left', size: 'medium', color: '#000', fontFamily: 'Georgia, serif', align: 'left', bg: '#fff' } } });
    const el = await mount();
    expect(el.querySelector('select').value).toBe('ui-sans-serif, system-ui, sans-serif');
  });
});

describe('Animate', () => {
  const mount = async () => (await import('../components/AnimatePage.js')).AnimatePage();
  it('upload deep link: Source frame preview, resolution 720p, default buttons, disabled with empty prompt, no frame -> No frame', async () => {
    const el = await mount();
    expect(el.querySelector('[data-source-frame]').textContent).toContain('No frame');
    expect(el.querySelector('[data-action="upload-frame"]').textContent).toBe('Upload frame');
    expect(el.querySelector('[data-source-frame]').textContent).toContain('For 9:16 stories, upload or pick a 9:16 frame.');
    expect(el.querySelector('[data-action="animate"]').disabled).toBe(true); // no frame
    expect([...el.querySelectorAll('[data-default-prompt]')].map((b) => b.textContent)).toEqual(['Use default (asset)', 'Use default (photoshoot)', 'Use default (upload)']);
    const on = [...el.querySelectorAll('[data-resolution]')].filter((b) => b.getAttribute('aria-pressed') === 'true').map((b) => b.dataset.resolution);
    expect(on).toEqual(['720p']);
    expect(el.querySelector('[data-rendersEmpty], [data-renders-empty]').textContent).toBe('No animations yet. Pick a frame above and animate it.');
  });
  it('?image=&sourceType=asset&sourceId=&brandId= sets the frame, the default prompt buttons swap the prompt, and an empty prompt disables Animate', async () => {
    at('?brandId=b1&image=' + encodeURIComponent('https://img/a.png') + '&sourceType=asset&sourceId=a9');
    const el = await mount();
    expect(el.querySelector('img[alt="Source image"]').getAttribute('src')).toBe('https://img/a.png');
    expect(el.querySelector('[data-action="upload-frame"]').textContent).toBe('Replace');
    const animate = el.querySelector('[data-action="animate"]');
    expect(animate.disabled).toBe(false);
    el.querySelector('[data-default-prompt="photoshoot"]').click();
    expect(el.querySelector('textarea').value).toMatch(/Slow rotational camera move/);
    type(el.querySelector('textarea'), '   ');
    expect(animate.disabled).toBe(true);
  });
  it('uploading a replacement frame sets the source to upload and clears the id; rendering saves a card in Renders', async () => {
    at('?brandId=b1&image=' + encodeURIComponent('https://img/a.png') + '&sourceType=asset&sourceId=a9');
    const el = await mount();
    const input = el.querySelector('[data-frame-input]');
    Object.defineProperty(input, 'files', { value: [new File(['x'], 'f.png', { type: 'image/png' })], configurable: true });
    input.dispatchEvent(new Event('change'));
    await vi.waitFor(() => expect(el.querySelector('img[alt="Source image"]').getAttribute('src')).toBe('https://img/uploaded.png'));
    expect(muapiMock.uploadBrandAsset).toHaveBeenCalled();
    muapiMock.videoI2V.mockImplementation(() => new Promise((r) => setTimeout(() => r('https://vid/out.mp4'), 10)));
    const animate = el.querySelector('[data-action="animate"]');
    animate.click();
    expect(animate.textContent).toBe('Rendering…');
    expect(animate.disabled).toBe(true);
    expect(el.querySelector('[data-renders]').textContent).toContain('rendering…');
    await vi.waitFor(() => expect(animate.textContent).toBe('Animate'));
    const saved = JSON.parse(localStorage.getItem('brand_animations'));
    expect(saved).toHaveLength(1);
    expect(saved[0]).toMatchObject({ sourceType: 'upload', sourceId: null, sourceImageUrl: 'https://img/uploaded.png', brandId: 'b1' });
    const video = el.querySelector('[data-renders] video');
    expect(video.loop).toBe(true);
    expect(video.muted).toBe(true);
    expect(video.controls).toBe(true);
    expect(video.poster).toContain('uploaded.png');
    expect(el.querySelector('[data-renders]').textContent).toContain('upload · 5s · 720p');
    expect(el.querySelector('[data-renders]').textContent).toContain('Open ↗');
  });
  it('a failed render shows an error card (first 100 chars) and the Renders list shows the latest 24 across brands', async () => {
    const many = Array.from({ length: 30 }, (_, i) => ({ id: `n${i}`, brandId: i % 2 ? 'b1' : 'other', sourceImageUrl: 'https://img/s.png', sourceType: 'asset', prompt: 'p', videoUrl: `https://vid/${i}.mp4`, duration: 5, resolution: '720p' }));
    localStorage.setItem('brand_animations', JSON.stringify(many));
    at('?brandId=b1&image=' + encodeURIComponent('https://img/a.png'));
    const el = await mount();
    expect(el.querySelectorAll('[data-renders] video')).toHaveLength(24);
    muapiMock.videoI2V.mockRejectedValueOnce(new Error('F'.repeat(300)));
    el.querySelector('[data-action="animate"]').click();
    await vi.waitFor(() => expect(el.querySelector('[data-action="animate"]').textContent).toBe('Animate'));
    const err = [...el.querySelectorAll('[data-renders] .text-red-400')].find((e) => e.textContent.startsWith('F'));
    expect(err.textContent).toHaveLength(100);
  });
});
