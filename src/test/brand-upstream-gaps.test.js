// @vitest-environment jsdom
import { describe, it, expect, beforeEach, vi } from 'vitest';

const muapiMock = vi.hoisted(() => ({ text: vi.fn(), vision: vi.fn(), image: vi.fn(), imageEdit: vi.fn(), imageEdit2: vi.fn(), videoI2V: vi.fn(), generateI2V: vi.fn(), uploadBrandAsset: vi.fn() }));
vi.mock('../lib/muapi.js', () => ({ muapi: muapiMock, MuapiClient: class {} }));

const BRAND = { id: 'b1', brandName: 'Acme <b>Co</b>', industry: 'x', logoUrl: 'https://x/logo.png', primaryColors: ['#112233'], toneOfVoice: [], brandPersonality: [], keyMessages: [] };
const at = (search) => window.history.replaceState({}, '', `/${search}#/x`);

beforeEach(() => {
  localStorage.clear(); vi.clearAllMocks(); at('?brandId=b1');
  localStorage.setItem('brand_dna_list', JSON.stringify([BRAND]));
});

describe('recommended platforms', () => {
  it('matches ids, families and the model\'s loose names', async () => {
    const { PLATFORMS, isRecommendedPlatform } = await import('../lib/platforms.js');
    const ids = (rec) => PLATFORMS.filter((p) => isRecommendedPlatform(p, rec)).map((p) => p.id);
    expect(ids(['instagram'])).toEqual(['instagram-feed', 'instagram-story']); // a family means all its formats
    expect(ids(['instagram-story', 'linkedin'])).toEqual(['instagram-story', 'linkedin']);
    expect(ids(['banner', 'youtube_thumb', 'email'])).toEqual(['web-banner', 'email', 'youtube']);
    expect(ids(['LinkedIn', 'Twitter'])).toEqual(['linkedin', 'twitter']);
    expect(ids([])).toEqual([]);
    expect(ids(undefined)).toEqual([]);
    expect(ids(['google_ad', 'tiktok'])).toEqual([]); // unknown names select nothing, no error
  });
});

describe('campaign page: concepts and per-concept asset generation', () => {
  const concept = { title: 'T <img src=x onerror="window.__xss=1">', theme: 'th', key_message: 'km', hook: 'The hook', cta: 'Go', tone_notes: 'warm', visual_direction: 'Neon skyline', recommended_platforms: ['instagram', 'banner'] };
  const mount = async (concepts = [concept], assets = []) => {
    localStorage.setItem('brand_campaigns', JSON.stringify([{ id: 'c1', brandId: 'b1', goal: 'product-launch', direction: 'summer', concepts, createdAt: '2026-01-01T00:00:00Z' }]));
    localStorage.setItem('brand_assets', JSON.stringify(assets));
    at('?campaignId=c1');
    const { CampaignPage } = await import('../components/CampaignPage.js');
    return CampaignPage();
  };

  it('shows Hook, Key message, CTA, Tone and Visual on each concept, as text not markup', async () => {
    const el = await mount();
    const card = el.querySelector('[data-concept="0"]');
    for (const t of ['Hook', 'The hook', 'Key message', 'CTA', 'Tone', 'warm', 'Visual', 'Neon skyline']) expect(card.textContent).toContain(t);
    expect(card.querySelector('img')).toBeNull();
    expect(window.__xss).toBeUndefined();
  });
  it('hides a row whose value is empty', async () => {
    const el = await mount([{ title: 'Only', hook: 'H' }]);
    const labels = [...el.querySelectorAll('[data-concept="0"] dt')].map((d) => d.textContent);
    expect(labels).toEqual(['Hook']);
  });
  it('the platform panel is closed by default and toggles Generate assets → / Hide platforms', async () => {
    const el = await mount();
    const toggle = el.querySelector('[data-action="toggle-platforms"]');
    const panel = el.querySelector('[data-platform-panel]');
    expect(toggle.textContent).toBe('Generate assets →');
    expect(panel.hidden).toBe(true);
    toggle.click();
    expect(toggle.textContent).toBe('Hide platforms');
    expect(panel.hidden).toBe(false);
  });
  it('ticks the recommended platforms, counts them, and labels the button', async () => {
    const el = await mount();
    const on = [...el.querySelectorAll('input[data-platform]')].filter((b) => b.checked).map((b) => b.dataset.platform);
    expect(on).toEqual(['instagram-feed', 'instagram-story', 'web-banner']);
    expect(el.querySelector('[data-selected-count]').textContent).toBe('3 selected');
    const gen = el.querySelector('[data-action="generate-assets"]');
    expect(gen.textContent).toBe('Generate 3');
    expect(gen.disabled).toBe(false);
  });
  it('ticks ALL 8 platforms when nothing in recommended_platforms matches', async () => {
    const el = await mount([{ ...concept, recommended_platforms: ['google_ad', 'tiktok'] }]);
    expect([...el.querySelectorAll('input[data-platform]')].filter((b) => b.checked)).toHaveLength(8);
    expect(el.querySelector('[data-action="generate-assets"]').textContent).toBe('Generate 8');
  });
  it('the count and button follow every tick and untick; with none ticked the button is disabled', async () => {
    const el = await mount();
    el.querySelectorAll('input[data-platform]').forEach((b) => { if (b.checked) { b.checked = false; b.dispatchEvent(new Event('change')); } });
    const gen = el.querySelector('[data-action="generate-assets"]');
    expect(gen.disabled).toBe(true);
    expect(el.querySelector('[data-selected-count]').textContent).toBe('0 selected');
    for (const id of ['linkedin', 'youtube']) { const b = el.querySelector(`input[data-platform="${id}"]`); b.checked = true; b.dispatchEvent(new Event('change')); }
    expect(gen.textContent).toBe('Generate 2');
    expect(gen.disabled).toBe(false);
  });
  it('generates with concurrency 3, shows per-platform progress, and one failure does not stop the others', async () => {
    let inFlight = 0; let peak = 0;
    muapiMock.text.mockImplementation(async () => {
      inFlight += 1; peak = Math.max(peak, inFlight);
      await new Promise((r) => setTimeout(r, 5));
      inFlight -= 1;
      return '{"headline":"H","body":"B","cta":"C"}';
    });
    muapiMock.image.mockResolvedValue('https://img/new.png');
    muapiMock.imageEdit.mockImplementation(async (_p, _r, aspect) => { if (aspect === '9:16') throw new Error('x'); return 'https://img/edit.png'; });
    muapiMock.image.mockRejectedValueOnce(new Error('boom '.repeat(40)));
    const el = await mount([{ ...concept, recommended_platforms: [] }]);
    el.querySelector('[data-action="generate-assets"]').click();
    await vi.waitFor(() => expect(el.querySelectorAll('[data-concept-assets] a[data-asset-id]').length).toBeGreaterThan(0));
    await vi.waitFor(() => expect(el.querySelector('[data-action="generate-assets"]').textContent).toBe('Generate 8'));
    expect(peak).toBeLessThanOrEqual(3);
    expect(peak).toBeGreaterThan(1);
    const saved = JSON.parse(localStorage.getItem('brand_assets'));
    expect(saved.length).toBeGreaterThanOrEqual(7);
    expect(saved.every((a) => a.campaignId === 'c1' && a.variants.conceptIndex === 0)).toBe(true);
  });
  it('groups generated assets under their own concept and links them to the editor', async () => {
    const el = await mount([{ title: 'A' }, { title: 'B' }], [
      { id: 'a1', campaignId: 'c1', platform: 'linkedin', format: 'LinkedIn — Feed (1:1)', headline: 'H1', cta: 'Go', imageUrl: 'https://img/1.png', variants: { conceptIndex: 1, platformId: 'linkedin' } },
      { id: 'a2', campaignId: 'c1', platform: 'email', headline: 'H2', variants: { platformId: 'email' } }, // no conceptIndex -> concept 0
    ]);
    const c0 = el.querySelector('[data-concept="0"]');
    const c1 = el.querySelector('[data-concept="1"]');
    expect(c0.textContent).toContain('Generated assets (1)');
    expect(c0.querySelector('[data-asset-id="a2"]')).toBeTruthy();
    expect(c1.querySelector('[data-asset-id="a1"]')).toBeTruthy();
    const link = c1.querySelector('[data-asset-id="a1"]');
    expect(link.getAttribute('href')).toContain('/asset-edit?id=a1');
    expect(link.textContent).toContain('LinkedIn — Feed (1:1)');
    expect(link.textContent).toContain('H1');
    expect(link.textContent).toContain('Edit →');
    expect(c0.querySelector('[data-asset-id="a2"]').textContent).toContain('no image');
  });
  it('shows the header (brand link, direction, New campaign) and the empty state', async () => {
    const el = await mount([]);
    expect(el.querySelector('h1').textContent).toBe('Product launch');
    expect(el.querySelector('[data-campaign-for]').textContent).toContain('— “summer”');
    expect(el.querySelector('[data-campaign-for] a').textContent).toContain('Acme');
    expect([...el.querySelectorAll('a')].some((a) => a.textContent === 'New campaign')).toBe(true);
    expect(el.querySelector('[data-no-concepts]').textContent).toBe('No concepts were saved for this campaign. Try regenerating.');
  });
});

describe('new campaign form', () => {
  it('preselects "product launch", has the upstream placeholder, and saves 4 concepts then opens the campaign', async () => {
    muapiMock.text.mockResolvedValue(JSON.stringify([{ title: 'A' }, { title: 'B' }, { title: 'C' }, { title: 'D' }]));
    const { CampaignWizard, DIRECTION_PLACEHOLDER } = await import('../components/CampaignWizard.js');
    const el = CampaignWizard();
    expect(el.querySelector('[data-goal="product-launch"]').getAttribute('aria-checked')).toBe('true');
    expect(el.querySelector('textarea').placeholder).toBe(DIRECTION_PLACEHOLDER);
    expect(el.textContent).toContain('Custom direction (optional)');
    const btn = el.querySelector('[data-action="generate-concepts"]');
    expect(btn.textContent).toBe('Generate 4 concepts');
    el.querySelector('[data-goal="sales"]').click();
    el.querySelector('textarea').value = '  summer  ';
    el.querySelector('textarea').dispatchEvent(new Event('input'));
    btn.click();
    expect(btn.textContent).toBe('Generating concepts…');
    expect(btn.disabled).toBe(true);
    await vi.waitFor(() => expect(JSON.parse(localStorage.getItem('brand_campaigns') || '[]')).toHaveLength(1));
    const c = JSON.parse(localStorage.getItem('brand_campaigns'))[0];
    expect(c).toMatchObject({ brandId: 'b1', goal: 'sales', direction: 'summer' });
    expect(c.concepts).toHaveLength(4);
    expect(muapiMock.text.mock.calls[0][0]).toContain('USER DIRECTION: summer');
  });
  it('shows a red error box when generation fails', async () => {
    muapiMock.text.mockRejectedValue(new Error('no credits'));
    const { CampaignWizard } = await import('../components/CampaignWizard.js');
    const el = CampaignWizard();
    el.querySelector('[data-action="generate-concepts"]').click();
    await vi.waitFor(() => expect(el.querySelector('[role="alert"]').textContent).toContain('no credits'));
  });
});

describe('Photo Studio results', () => {
  const shots = [
    { id: 's1', brandId: 'b1', imageUrl: 'https://img/1.png', styleLabel: 'Scandi living', styleId: 'scandi_living', category: 'home', aspect: '16:9' },
    { id: 's2', brandId: 'b1', imageUrl: 'https://img/2.png', styleLabel: 'Dark techy', styleId: 'dark_techy', category: 'tech', aspect: '1:1' },
    { id: 's3', brandId: 'other', imageUrl: 'https://img/3.png', styleLabel: 'Not mine', styleId: 'x', aspect: '1:1' },
    { id: 's4', brandId: null, imageUrl: 'https://img/4.png', styleLabel: 'No brand shot', styleId: 'y', aspect: '1:1' },
  ];
  it('lists this brand\'s saved shots (not other brands\'), each with an image link, style, category and Animate →', async () => {
    localStorage.setItem('brand_photoshoots', JSON.stringify(shots));
    const { PhotoStudioPage } = await import('../components/PhotoStudioPage.js');
    const el = PhotoStudioPage();
    const cards = el.querySelectorAll('[data-photoshoot-id]');
    expect([...cards].map((c) => c.dataset.photoshootId)).toEqual(['s1', 's2']);
    const open = cards[0].querySelector('[data-photo-open]');
    expect(open.getAttribute('href')).toBe('https://img/1.png');
    expect(open.getAttribute('target')).toBe('_blank');
    expect(open.getAttribute('rel')).toContain('noopener');
    expect(cards[0].textContent).toContain('Scandi living');
    expect(cards[0].textContent).toContain('home');
    const animate = cards[0].querySelector('[data-animate-link]');
    expect(animate.textContent).toBe('Animate →');
    const href = new URL(animate.getAttribute('href'), 'http://x');
    expect(href.pathname).toBe('/animate');
    expect(Object.fromEntries(href.searchParams)).toEqual({ image: 'https://img/1.png', sourceType: 'photoshoot', sourceId: 's1', brandId: 'b1' });
  });
  it('with "No brand logo" selected, shows only the shots made with no brand', async () => {
    localStorage.setItem('brand_photoshoots', JSON.stringify(shots));
    const { PhotoStudioPage } = await import('../components/PhotoStudioPage.js');
    const el = PhotoStudioPage();
    const sel = [...el.querySelectorAll('select')].find((s) => s.textContent.includes('No brand logo'));
    sel.value = ''; sel.dispatchEvent(new Event('change'));
    expect([...el.querySelectorAll('[data-photoshoot-id]')].map((c) => c.dataset.photoshootId)).toEqual(['s4']);
    expect(el.querySelector('[data-brand-context]').hidden).toBe(true);
  });
  it('shows the empty state and the brand context line', async () => {
    const { PhotoStudioPage } = await import('../components/PhotoStudioPage.js');
    const el = PhotoStudioPage();
    expect(el.querySelector('[data-photo-empty]').textContent).toBe('No shots yet. Upload a product and pick a style.');
    expect(el.querySelector('[data-brand-context]').textContent).toBe('Brand context: Acme <b>Co</b>');
    expect(el.textContent).toContain('Results');
  });
  it('a brand name with markup is shown as text in the dropdown', async () => {
    const { PhotoStudioPage } = await import('../components/PhotoStudioPage.js');
    const el = PhotoStudioPage();
    const opt = [...el.querySelectorAll('option')].find((o) => o.textContent.includes('Acme'));
    expect(opt.textContent).toBe('Acme <b>Co</b>');
    expect(el.querySelector('select option b')).toBeNull();
  });
});

describe('Animate: duration slider and deep links', () => {
  const mount = async () => (await import('../components/AnimatePage.js')).AnimatePage();
  it('duration is a 3-12 s slider that updates its label', async () => {
    const el = await mount();
    const slider = el.querySelector('[data-duration-slider]');
    expect([slider.min, slider.max, slider.step]).toEqual(['3', '12', '1']);
    slider.value = '9'; slider.dispatchEvent(new Event('input'));
    expect(el.querySelector('[data-duration-value]').textContent).toBe('9s');
    slider.value = '12'; slider.dispatchEvent(new Event('input'));
    expect(el.querySelector('[data-duration-value]').textContent).toBe('12s');
  });
  it('?image=&sourceType=photoshoot&sourceId= preloads the shot and its motion prompt', async () => {
    localStorage.setItem('brand_photoshoots', JSON.stringify([{ id: 's1', brandId: 'b1', imageUrl: 'https://img/1.png', styleLabel: 'Scandi', styleId: 's' }]));
    at('?brandId=b1&image=' + encodeURIComponent('https://img/1.png') + '&sourceType=photoshoot&sourceId=s1');
    const el = await mount();
    expect(el.querySelector('img[alt="Source image"]').getAttribute('src')).toBe('https://img/1.png');
    expect(el.querySelector('textarea').value).toMatch(/Slow rotational camera move/);
    expect(el.querySelector('select').value).toBe('s1'); // the matching photoshoot is selected
  });
  it('?sourceType=asset and the upload default pick the right source and prompt', async () => {
    at('?image=' + encodeURIComponent('https://img/a.png') + '&sourceType=asset');
    expect((await mount()).querySelector('textarea').value).toMatch(/push-in toward the focal subject/);
    at('?image=' + encodeURIComponent('https://img/u.png'));
    expect((await mount()).querySelector('textarea').value).toMatch(/Cinematic motion that suits the image/);
  });
  it('refuses a non-http(s) image link (no javascript:/data: into the page)', async () => {
    for (const bad of ['javascript:alert(1)', 'data:text/html;base64,PHNjcmlwdD4=', '//evil.test/x.png', 'ftp://x/y.png']) {
      at('?image=' + encodeURIComponent(bad));
      expect((await mount()).querySelector('img[alt="Source image"]')).toBeNull();
    }
  });
});

describe('parity with upstream Open-Pomelli (found by running both side by side)', () => {
  it('platform specs match upstream: labels, copy caps, tone and image hints', async () => {
    const { PLATFORMS } = await import('../lib/platforms.js');
    const by = Object.fromEntries(PLATFORMS.map((p) => [p.id, p]));
    expect(by['instagram-feed']).toMatchObject({ label: 'Instagram — Feed (1:1)', aspect: '1:1' });
    expect(by['instagram-feed'].copy).toMatchObject({ headlineMaxWords: 8, bodyMaxWords: 25, ctaMaxWords: 3, tone: 'casual, scroll-stopping, lower-case' });
    expect(by['instagram-story'].copy).toMatchObject({ headlineMaxWords: 6, bodyMaxWords: 0, tone: 'punchy, single-line hook' }); // story has no body copy
    expect(by.youtube.copy).toMatchObject({ headlineMaxWords: 5, bodyMaxWords: 0, ctaMaxWords: 0 }); // thumbnail: headline only
    expect(by.linkedin.copy.bodyMaxWords).toBe(35);
    expect(by['web-banner'].label).toBe('Web — Hero Banner (16:9)');
    expect(by.twitter.copy.tone).toBe('sharp, opinionated, one-liner energy');
    for (const p of PLATFORMS) expect(p.copy.imageHint.length).toBeGreaterThan(30);
    expect(PLATFORMS).toHaveLength(8);
  });
  it('goals are labelled like upstream and each card shows its description', async () => {
    const { CAMPAIGN_GOALS } = await import('../lib/campaignGenerator.js');
    expect(CAMPAIGN_GOALS.map((g) => g.label)).toEqual(['Product launch', 'Lead generation', 'Brand awareness', 'Engagement', 'Thought leadership', 'Direct sales']);
    const { CampaignWizard } = await import('../components/CampaignWizard.js');
    const el = CampaignWizard();
    const card = el.querySelector('[data-goal="product-launch"]');
    expect(card.textContent).toContain('Product launch');
    expect(card.textContent).toContain('Announce a new product or feature');
    expect(el.querySelectorAll('[data-goal]')).toHaveLength(6);
  });
  it('the concept prompt asks for a bare array like upstream and reads either an array or {concepts}', async () => {
    const { generateCampaignConcepts } = await import('../lib/campaignGenerator.js');
    muapiMock.text.mockResolvedValueOnce('```json\n[{"title":"A","recommended_platforms":["instagram"]},{"title":"B"}]\n```');
    const concepts = await generateCampaignConcepts(BRAND, 'sales', 'be bold');
    expect(concepts.map((c) => c.title)).toEqual(['A', 'B']);
    const prompt = muapiMock.text.mock.calls.at(-1)[0];
    expect(prompt).toContain('Return STRICT JSON only — an array of 4 objects');
    expect(prompt).toContain('"recommended_platforms": ["instagram","linkedin","facebook","twitter","email","banner","youtube_thumb","google_ad"]');
    expect(prompt).toContain('USER DIRECTION: be bold');
    muapiMock.text.mockResolvedValueOnce('{"concepts":[{"title":"C"}]}');
    expect((await generateCampaignConcepts(BRAND, 'sales')).map((c) => c.title)).toEqual(['C']);
    muapiMock.text.mockResolvedValueOnce('not json at all');
    await expect(generateCampaignConcepts(BRAND, 'sales')).rejects.toThrow();
  });
  it('the model\'s screenshot colours come first, then the site\'s CSS colours (upstream order)', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, json: async () => ({ ok: true, data: { title: 'T', bodyText: 'B', screenshot: 'abc', rawColors: ['rgb(0, 117, 222)', 'rgb(0, 117, 222)', 'rgb(255, 0, 0)'], logoCandidates: [] } }) })));
    muapiMock.uploadBrandAsset.mockResolvedValue('https://img/shot.png');
    muapiMock.text.mockResolvedValue('{"brand_name":"B"}');
    muapiMock.vision.mockResolvedValue('{"primary_colors":["#abcdef"],"secondary_colors":["#123456"]}');
    const { analyzeBrand } = await import('../lib/brandAnalyzer.js');
    const dna = await analyzeBrand('https://acme.test');
    expect(dna.primaryColors).toEqual(['#abcdef', '#0075de', '#ff0000']); // vision first, then CSS by frequency
    expect(dna.secondaryColors[0]).toBe('#123456');
    vi.unstubAllGlobals();
  });
  it('photo studio sends the logo (even an SVG) as a reference, and retries without it if rejected', async () => {
    const { generateProductPhoto } = await import('../lib/photoStudio.js');
    muapiMock.imageEdit2.mockResolvedValueOnce('https://img/ok.png');
    await generateProductPhoto({ productImageUrl: 'https://x/p.png', logoUrl: 'https://x/logo.svg', category: 'home', style: 'scandi_living' });
    expect(muapiMock.imageEdit2.mock.calls.at(-1)[1]).toEqual(['https://x/p.png', 'https://x/logo.svg']);
    muapiMock.imageEdit2.mockClear();
    muapiMock.imageEdit2.mockRejectedValueOnce(new Error('Generation failed: The file format is not supported')).mockResolvedValueOnce('https://img/retry.png');
    const r = await generateProductPhoto({ productImageUrl: 'https://x/p.png', logoUrl: 'https://x/logo.svg', category: 'home', style: 'scandi_living' });
    expect(muapiMock.imageEdit2.mock.calls.map((c) => c[1])).toEqual([['https://x/p.png', 'https://x/logo.svg'], ['https://x/p.png']]);
    expect(r.imageUrl).toBe('https://img/retry.png');
    muapiMock.imageEdit2.mockClear(); muapiMock.imageEdit2.mockRejectedValue(new Error('boom'));
    await expect(generateProductPhoto({ productImageUrl: 'https://x/p.png', logoUrl: null, category: 'home', style: 'scandi_living' })).rejects.toThrow('boom'); // no logo: nothing to retry without
    expect(muapiMock.imageEdit2).toHaveBeenCalledTimes(1);
  });
});
