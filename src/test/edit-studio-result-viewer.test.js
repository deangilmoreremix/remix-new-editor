// @vitest-environment jsdom
// Edit Studio: the muapi Studio apps shown next to the 16 built-in tools.
import { describe, test, expect, vi, beforeEach } from 'vitest';

vi.mock('../lib/muapi.js', () => ({
  muapi: {
    generateI2I: vi.fn(async () => ({ url: 'https://cdn.muapi.ai/result.png' })),
    generateI2V: vi.fn(async () => ({ url: 'https://cdn.muapi.ai/result.mp4' })),
    processV2V: vi.fn(async () => ({ url: 'https://cdn.muapi.ai/swapped.mp4' })),
    calculateDynamicCost: vi.fn(async () => ({ cost: 0.07 })),
  },
}));
vi.mock('../lib/generationHistory.js', () => ({ registerGeneration: vi.fn() }));
vi.mock('../lib/studioChrome.js', () => ({ mountStudioChrome: vi.fn() }));
vi.mock('../components/AuthModal.js', () => ({ AuthModal: vi.fn() }));
vi.mock('../components/personalize/personalizePopover.js', () => ({ replaceTokensInPrompt: (text) => text }));
vi.mock('../lib/attachmentToolbar.js', () => ({ createAttachmentToolbar: vi.fn(() => ({})) }));
vi.mock('../lib/loading.js', () => ({ showToast: vi.fn() }));
vi.mock('../lib/thumbnails.js', () => ({
  getToolThumbnail: (id) => `/thumbnails/tools/${id}.webp`,
  createThumbnailImg: (src, alt) => Object.assign(document.createElement('img'), { src, alt }),
  createStudioHeader: (_id, title, subtitle) => {
    const el = document.createElement('div');
    el.innerHTML = '<h2></h2><p></p>';
    el.querySelector('h2').textContent = title;
    el.querySelector('p').textContent = subtitle;
    return el;
  },
}));
const pickers = [];
vi.mock('../components/UploadPicker.js', () => ({
  createUploadPicker: vi.fn((opts) => {
    const picker = { opts, trigger: document.createElement('button'), panel: document.createElement('div'), reset: vi.fn(), setMaxImages: vi.fn() };
    pickers.push(picker);
    return picker;
  }),
}));
vi.mock('../lib/muapiStudioMedia.js', () => ({
  resolveMuapiMediaRef: vi.fn(async (ref) => ref.url),
  resolveMuapiMediaRefs: vi.fn(async (refs) => refs.map((ref) => ref.url)),
  ingestStudioUpload: vi.fn(),
}));

import { EditStudio } from '../components/EditStudio.js';
import { muapi } from '../lib/muapi.js';

// Leaving Edit Studio must release the shared result viewer (its document listeners and mini-player).
function mount(slug) {
  pickers.length = 0;
  window.history.replaceState(null, '', slug ? `/?tool=${slug}#/edit` : '/#/edit');
  const el = EditStudio();
  document.body.innerHTML = '';
  document.body.appendChild(el);
  return el;
}
const button = (el, re) => [...el.querySelectorAll('button')].find((b) => re.test(b.textContent.trim()));
const SOURCE = 0;

beforeEach(() => { localStorage.setItem('muapi_key', 'test-key'); muapi.generateI2V.mockClear(); });

describe('Edit Studio result viewer lifecycle', () => {
  test('a finished video plays in the shared viewer and leaving the studio releases it', async () => {
    const el = mount('app-mukbang');
    pickers[SOURCE].opts.onSelect({ url: 'https://x/me.png', assetId: null });
    const duration = el.querySelector('[data-control-key="duration"]');
    duration.value = '8';
    button(el, /^(Apply Edit|Generate)/).click();
    await vi.waitFor(() => expect(muapi.generateI2V).toHaveBeenCalledTimes(1));
    await vi.waitFor(() => expect(el.querySelector('[data-edit-video-box] .result-shared-viewer .pm-root')).not.toBeNull());
    expect(document.querySelectorAll('.pm-root')).toHaveLength(1);
    el.cleanup();
    expect(document.querySelectorAll('.pm-root')).toHaveLength(0);
    expect(document.querySelectorAll('.result-shared-viewer')).toHaveLength(0);
  });
});
