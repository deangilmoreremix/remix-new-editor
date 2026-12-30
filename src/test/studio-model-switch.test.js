// @vitest-environment jsdom
// The model picked in a studio is the model sent, with that model's settings.
import { describe, it, expect, vi, beforeEach } from 'vitest';

const h = vi.hoisted(() => ({ pickers: {}, upload: {}, calls: [] }));

vi.mock('../lib/muapi.js', () => {
  const rec = (method) => vi.fn(async (params) => { h.calls.push({ method, params }); return { url: 'https://example.com/out.png' }; });
  const muapi = { uploadFile: vi.fn(async (f) => `https://example.com/${f.name}`), pollForResult: vi.fn() };
  for (const m of ['generateImage', 'generateI2I', 'generateVideo', 'generateI2V', 'processV2V', 'processLipSync']) muapi[m] = rec(m);
  return { muapi };
});
vi.mock('../lib/apiKeyManager.js', () => ({
  apiKeyManager: { getKey: () => 'k', getMuapiKey: () => 'k', getOpenAIKey: () => null, getPexelsKey: () => null, getVideoDBKey: () => null },
}));
vi.mock('../lib/clerkEntitlements.js', () => ({ requireEntitlement: async () => true }));
vi.mock('../components/upstream-picker/mountUpstreamModelPicker.jsx', () => ({
  mountUpstreamModelPicker: (opts) => { h.pickers[opts.kind] = opts; return { open() {}, close() {} }; },
}));
vi.mock('../lib/modelSelectorUI.js', async (orig) => ({
  ...(await orig()),
  mountModelSelector: (_el, opts) => { h.pickers.list = opts; },
  mountVideoModelSelector: (opts) => { h.pickers.cinema = opts; return { open() {}, close() {}, refresh() {} }; },
}));
vi.mock('../components/UploadPicker.js', () => ({
  createUploadPicker: (opts) => {
    h.upload = opts;
    return { trigger: document.createElement('button'), panel: document.createElement('div'), open() {}, close() {}, reset() {}, clear() {}, setMaxImages() {} };
  },
}));

import { ImageStudio } from '../components/ImageStudio.js';
import { LipSyncStudio } from '../components/LipSyncStudio.js';
import { CommercialStudio } from '../components/CommercialStudio.js';
import { CinemaStudio } from '../components/CinemaStudio.js';
import { VideoStudio } from '../components/VideoStudio.js';
import { createAdvancedControls } from '../lib/studioControls.js';
import { getModelById, t2iModels, imageLipSyncModels } from '../lib/models.js';

Element.prototype.scrollIntoView ||= () => {};

const tick = (ms = 30) => new Promise((r) => setTimeout(r, ms));
const mount = async (Studio) => {
  const el = await Studio();
  document.body.appendChild(el);
  await tick();
  return el;
};
const button = (el, text) => [...el.querySelectorAll('button')].find((b) => b.textContent.trim().startsWith(text));
const sent = async (method) => {
  await vi.waitFor(() => expect(h.calls.some((c) => c.method === method)).toBe(true), { timeout: 4000 });
  return h.calls.find((c) => c.method === method).params;
};
const type = (el, text) => {
  const ta = el.querySelector('textarea');
  ta.value = text;
  ta.dispatchEvent(new Event('input', { bubbles: true }));
};

beforeEach(() => {
  document.body.innerHTML = '';
  localStorage.clear();
  h.calls.length = 0;
  h.pickers = {};
});

describe('advanced controls', () => {
  it('are rebuilt for the new model and never carry the model id', () => {
    const box = document.createElement('div');
    const controls = createAdvancedControls({
      model: { id: 'a', inputs: { steps: { type: 'integer', default: 25 } } },
      container: box,
      extraInputs: { style: { type: 'string', title: 'Style' } },
    });
    controls.setValue('steps', 40);
    controls.update({ id: 'b', inputs: { cfg: { type: 'integer', default: 3 } } });
    expect(controls.getPayload()).toEqual({ cfg: 3 });
    expect(box.textContent).toContain('cfg');
    expect(box.textContent).not.toContain('steps');
    controls.update(undefined);
    expect(controls.getPayload()).toEqual({});
  });
});

describe('Image Studio', () => {
  const pick = (el, id, mode = 't2i') => {
    el.querySelector('#model-btn').click();
    const variant = { model: getModelById(id) || { id }, mode };
    h.pickers.image.onSelect({ variantsByMode: { [mode]: variant }, defaultVariant: variant }, mode);
  };

  it('sends the picked model without the previous model settings', async () => {
    localStorage.setItem('image_studio_settings', JSON.stringify({ model: 'flux-dev' }));
    const el = await mount(ImageStudio);
    const next = t2iModels.find((m) => m.id !== 'flux-dev' && !m.inputs?.steps && m.id !== 'flux-schnell' && !m.id.startsWith('nano') && !m.id.startsWith('sdxl'));
    pick(el, next.id);
    type(el, 'a cat');
    button(el, 'Generate').click();
    const params = await sent('generateImage');
    expect(params.model).toBe(next.id);
    expect(params).not.toHaveProperty('steps');
    expect(params).not.toHaveProperty('guidance_scale');
  });

  it('shows and sends the new model settings', async () => {
    const el = await mount(ImageStudio);
    pick(el, 'flux-dev');
    expect(el.querySelector('#advanced-panel').textContent).toContain('Steps');
    type(el, 'a cat');
    button(el, 'Generate').click();
    const params = await sent('generateImage');
    expect(params).toMatchObject({ model: 'flux-dev', steps: 25 });
  });

  it('follows the model switch made by adding a reference image', async () => {
    localStorage.setItem('image_studio_settings', JSON.stringify({ model: 'flux-dev' }));
    const el = await mount(ImageStudio);
    h.upload.onSelect({ url: 'https://example.com/a.png', urls: ['https://example.com/a.png'] });
    button(el, 'Generate').click();
    const params = await sent('generateI2I');
    expect(params.model).not.toBe('flux-dev');
    expect(el.querySelector('#model-btn-label').textContent).toBe((await import('../lib/models.js')).getI2IModelById(params.model).name);
  });

  // These models declare a provider-version setting that is also called `model`.
  it('keeps the picked model when the model has its own version setting', async () => {
    const el = await mount(ImageStudio);
    h.upload.onSelect({ url: 'https://example.com/a.png', urls: ['https://example.com/a.png'] });
    pick(el, 'topaz-upscale-image-creative', 'i2i');
    button(el, 'Generate').click();
    const params = await sent('generateI2I');
    expect(params.model).toBe('topaz-upscale-image-creative');
    expect(params.modelVersion).toBe('Bloom 2');
  });
});

describe('Lip Sync Studio', () => {
  it('sends the picked model', async () => {
    const el = await mount(LipSyncStudio);
    for (const [kind, name, mime] of [['image', 'face.png', 'image/png'], ['audio', 'voice.mp3', 'audio/mpeg']]) {
      const input = [...el.querySelectorAll('input[type="file"]')].find((i) => i.accept.startsWith(kind));
      Object.defineProperty(input, 'files', { value: [new File(['x'], name, { type: mime })], configurable: true });
      await input.onchange({ target: input });
    }
    const next = imageLipSyncModels[1];
    el.querySelector('#ls-model-btn').click();
    h.pickers.list.onSelectModel(next);
    button(el, 'Generate').click();
    const params = await sent('processLipSync');
    expect(params.model).toBe(next.id);
  });
});

describe('Commercial Studio', () => {
  it('sends the picked model', async () => {
    const el = await mount(CommercialStudio);
    h.upload.onSelect({ url: 'https://example.com/p.png', urls: ['https://example.com/p.png'] });
    el.querySelector('[data-tour="model"]').click();
    const picked = h.pickers.list.models.find((m) => m.id !== h.pickers.list.selectedModelId);
    h.pickers.list.onSelectModel(picked);
    button(el, 'Generate Product Shot').click();
    const params = await sent('generateI2I');
    expect(params.model).toBe(picked.id);
  });
});

describe('Cinema Studio', () => {
  it('drops the previous model settings and offers the new ones', async () => {
    const el = await mount(CinemaStudio);
    const pickModel = (id) => {
      el.querySelector('[data-help="model"]').click();
      const variant = { model: { id }, mode: 't2v' };
      h.pickers.cinema.onSelectModel({ variantsByMode: { t2v: variant } }, 't2v');
    };
    const panel = () => el.querySelector('#close-cinema-adv-btn').closest('div').parentElement.textContent;
    pickModel('openai-sora');
    expect(panel()).toContain('Negative Prompt');
    pickModel('veo3-text-to-video');
    expect(panel()).not.toContain('Negative Prompt');
    type(el, 'a city');
    button(el, 'GENERATE').click();
    const params = await sent('generateVideo');
    expect(params.model).toBe('veo3-text-to-video');
    expect(params).not.toHaveProperty('seed');
  });
});

describe('Video Studio', () => {
  it('rebuilds the advanced settings for the picked model', async () => {
    const el = await mount(VideoStudio);
    const pickModel = (id) => {
      el.querySelector('#v-model-btn').click();
      const variant = { model: { id }, mode: 't2v' };
      h.pickers.video.onSelect({ variantsByMode: { t2v: variant }, defaultVariant: variant }, 't2v');
    };
    pickModel('openai-sora');
    el.querySelector('#v-advanced-btn').click();
    const panel = () => el.querySelector('#v-advanced-controls-container').textContent;
    expect(panel()).toContain('Negative Prompt');
    pickModel('veo3-text-to-video');
    expect(panel()).not.toContain('Negative Prompt');
    type(el, 'a city');
    button(el, 'Generate').click();
    const params = await sent('generateVideo');
    expect(params.model).toBe('veo3-text-to-video');
    expect(params).not.toHaveProperty('seed');
  });
});
