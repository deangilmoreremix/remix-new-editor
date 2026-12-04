import { muapi } from '../lib/muapi.js';
import { runFreeEdit, isFreeEditTool, FILL_MODES, UPSCALE_METHODS, FREE_ENGINE_TOOLS } from '../lib/freeImageEdit/index.js';
import { extForType } from '../lib/freeImageEdit/exportImage.js';
import { createStudioVideoPagesButton } from './studio/studioVideoPagesButton.js';
import { registerGeneration } from '../lib/generationHistory.js';
import { mountStudioChrome } from '../lib/studioChrome.js';
import { AuthModal } from './AuthModal.js';
import { createUploadPicker } from './UploadPicker.js';
import { getToolThumbnail, createThumbnailImg, createStudioHeader } from '../lib/thumbnails.js';
import { replaceTokensInPrompt } from './personalize/personalizePopover.js';
import {
  AI_EDIT_MODEL_IDS, PRODUCT_MODEL_IDS,
  EFFECT_MODEL_IDS, ANGLE_MODEL_IDS, CHARACTER_MODEL_IDS,
  getModelSpec, getModelInfo,
} from './edit/editModels.js';
import { showToast } from '../lib/loading.js';
import { createMediaRemoveButton } from '../lib/studioHelpers.js';
import { createMaskPainter } from './edit/maskPainter.js';
import { createBatchView } from './edit/batchView.js';
import { createCameraAngleControl } from './edit/cameraAngleControl.js';
import { upgradeResultVideo, releaseResultViewer } from './studio/resultViewer.js';
import {
  EDIT_APPS, getEditAppBySlug, getEditAppGroups, buildAppPrompt, splitAppControlValues, validateAppInputs, formatAppCost,
} from '../lib/muapiEditApps.js';

// Edit Studio: a gallery of 16 image tools, plus the muapi Studio apps (EDIT_APPS) in a second
// section below them. Apps open in the same tool studio, with their own presets and controls.
// (Original description:) a gallery of 16 image tools. Clicking a tool opens its own
// studio (inputs, settings, before/after preview) at /?tool=<slug>#/edit.
// Tools with several models (AI Edit, Upscale, Product Shot, Photo Effects,
// Character & Reference) show a Model picker; the studio adapts to the model.

export const EDIT_TOOLS = [
  {
    id: 'ai-object-eraser',
    slug: 'remove-object',
    local: true,
    howTo: 'Upload a photo, paint over what you want gone, then apply. Free: an on-device AI model fills the gap, no credits. The first use downloads a 200 MB model.',
    secondary: { key: 'mask_image_url', label: 'Mask image (optional)', hint: 'Upload a mask instead of painting: white = remove, black = keep.', optional: true },
    name: 'Remove Object',
    description: 'Erase unwanted objects from images',
    icon: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M20 5H9l-7 7 7 7h11a2 2 0 002-2V7a2 2 0 00-2-2z"/><line x1="18" y1="9" x2="12" y2="15"/><line x1="12" y1="9" x2="18" y2="15"/></svg>',
    hasPrompt: false,
  },
  {
    id: 'ai-background-remover',
    slug: 'remove-background',
    local: true,
    howTo: 'Upload a photo and get a clean cut-out with a transparent background. Free: runs on your device.',
    name: 'Remove Background',
    description: 'Clean background removal',
    icon: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="18" height="18" rx="2"/><path d="M3 3l18 18"/></svg>',
    hasPrompt: false,
  },
  {
    id: 'ai-image-extension',
    slug: 'extend-image',
    howTo: 'Upload a photo and AI paints in more scene around its edges.',
    name: 'Extend Image',
    description: 'AI outpainting to expand images',
    icon: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="15 3 21 3 21 9"/><polyline points="9 21 3 21 3 15"/><line x1="21" y1="3" x2="14" y2="10"/><line x1="3" y1="21" x2="10" y2="14"/></svg>',
    hasPrompt: false,
  },
  {
    id: 'seedream-5.0-edit',
    slug: 'ai-edit',
    models: AI_EDIT_MODEL_IDS,
    howTo: 'Upload a photo and describe the change, e.g. "make it night time".',
    promptRequired: true,
    name: 'AI Edit',
    description: 'Instruction-based image editing',
    icon: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M11 4H4a2 2 0 00-2 2v14a2 2 0 002 2h14a2 2 0 002-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 013 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>',
    hasPrompt: true,
    promptPlaceholder: 'Describe the edit...',
    controls: [
      { type: 'select', key: 'aspect_ratio', label: 'Aspect Ratio', options: ['1:1', '16:9', '9:16', '4:3', '3:4', '2:3', '3:2', '21:9'], default: '1:1' },
      { type: 'select', key: 'quality', label: 'Quality', options: ['basic', 'high'], default: 'basic' },
    ],
  },
  {
    id: 'ideogram-v3-reframe',
    slug: 'reframe',
    local: true,
    howTo: 'Upload a photo and pick a new aspect ratio. Free: runs on your device, fills the new space with a blurred copy, black bars, or crops.',
    name: 'Reframe',
    description: 'Change the aspect ratio, free on your device',
    icon: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="2" y="2" width="20" height="20" rx="2"/><rect x="6" y="6" width="12" height="12" rx="1"/></svg>',
    hasPrompt: false,
    controls: [
      { type: 'select', key: 'aspect_ratio', label: 'Aspect Ratio', options: ['16:9', '9:16', '1:1', '4:3', '3:4', '21:9'], default: '1:1' },
      { type: 'select', key: 'fill', label: 'New space', options: FILL_MODES.map(f => f.label), default: FILL_MODES[0].label },
    ],
  },
  {
    id: 'ai-dress-change',
    slug: 'change-dress',
    howTo: 'Upload a photo of a person and a photo of the outfit to put on them.',
    secondary: { key: 'garment_image_url', label: 'Outfit image', hint: 'A clear photo of the clothing item.' },
    name: 'Change Dress',
    description: 'AI outfit and clothing swap',
    icon: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M20.38 3.46L16 2 12 5.5 8 2l-4.38 1.46a2 2 0 00-1.34 2.31l2.1 9.89A2 2 0 006.34 17H7l-2 5h14l-2-5h.66a2 2 0 001.96-1.34l2.1-9.89a2 2 0 00-1.34-2.31z"/></svg>',
    hasPrompt: false,
  },
  {
    id: 'ai-skin-enhancer',
    slug: 'enhance-skin',
    howTo: 'Upload a portrait for natural, professional skin retouching.',
    name: 'Enhance Skin',
    description: 'Professional skin retouching',
    icon: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><path d="M8 14s1.5 2 4 2 4-2 4-2"/><line x1="9" y1="9" x2="9.01" y2="9"/><line x1="15" y1="9" x2="15.01" y2="9"/></svg>',
    hasPrompt: false,
  },
  {
    id: 'ai-color-photo',
    slug: 'colorize',
    howTo: 'Upload a black-and-white photo to bring it to life in color.',
    name: 'Colorize',
    description: 'Add color to B&W photos',
    icon: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="13.5" cy="6.5" r="2.5"/><circle cx="19" cy="13" r="2.5"/><circle cx="7" cy="13" r="2.5"/><circle cx="13.5" cy="19.5" r="2.5"/></svg>',
    hasPrompt: false,
  },
  {
    id: 'add-image-watermark',
    slug: 'add-watermark',
    local: true,
    howTo: 'Upload a photo and your logo, then choose where it sits. Free: runs on your device.',
    secondary: { key: 'watermark_image_url', label: 'Watermark / logo image', hint: 'A PNG with a transparent background works best.' },
    name: 'Add Watermark',
    description: 'Overlay watermark on images',
    icon: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>',
    hasPrompt: false,
    controls: [
      { type: 'select', key: 'position', label: 'Position', options: ['top-left', 'top-right', 'bottom-left', 'bottom-right', 'center'], default: 'bottom-right' },
      { type: 'range', key: 'opacity', label: 'Opacity', min: 0, max: 100, step: 1, default: 70, unit: '%' },
      { type: 'range', key: 'scale', label: 'Size', min: 5, max: 100, step: 1, default: 20, unit: '%' },
    ],
  },
  {
    id: 'ai-image-upscaler',
    slug: 'upscale',
    local: true,
    controls: [
      { type: 'select', key: 'scale', label: 'Scale', options: ['2x', '4x'], default: '2x' },
      { type: 'select', key: 'method', label: 'Method', options: UPSCALE_METHODS.map(m => m.label), default: UPSCALE_METHODS[0].label },
    ],
    howTo: 'Upload a photo to sharpen it and increase its resolution. Free: runs on your device. Fast is instant; AI detail is slower and for small photos.',
    name: 'Upscale',
    description: 'AI image upscaling to higher resolution',
    icon: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="15 3 21 3 21 9"/><polyline points="9 21 3 21 3 15"/><line x1="21" y1="3" x2="14" y2="10"/><line x1="3" y1="21" x2="10" y2="14"/></svg>',
    hasPrompt: false,
  },
  {
    id: 'ai-image-face-swap',
    slug: 'face-swap',
    howTo: 'Upload the photo to change, then a clear photo of the new face.',
    secondary: { key: 'swap_url', label: 'New face photo', hint: 'A front-facing, well-lit face works best.' },
    name: 'Face Swap',
    description: 'Swap faces in images',
    icon: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10S17.52 2 12 2z"/><path d="M12 6v6l4 2"/></svg>',
    hasPrompt: false,
    controls: [
      { type: 'number', key: 'target_index', label: 'Target Face Index', min: 0, max: 10, step: 1, default: 0 },
    ],
  },
  {
    id: 'ai-product-shot',
    slug: 'product-shot',
    models: PRODUCT_MODEL_IDS,
    howTo: 'Upload a product photo and describe the scene to place it in.',
    promptRequired: true,
    name: 'Product Shot',
    description: 'Create professional product images',
    icon: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="12" cy="12" r="3"/></svg>',
    hasPrompt: true,
    promptKey: 'scene_description',
    promptPlaceholder: 'Describe the product scene...',
  },
  {
    id: 'ai-ghibli-style',
    slug: 'ghibli-style',
    howTo: 'Upload any photo to redraw it in a hand-painted anime style.',
    name: 'Ghibli Style',
    description: 'Transform into Studio Ghibli art style',
    icon: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 2L2 7l10 5 10-5-10-5z"/><path d="M2 17l10 5 10-5"/><path d="M2 12l10 5 10-5"/></svg>',
    hasPrompt: false,
  },
  {
    id: 'image-effects',
    slug: 'photo-effects',
    models: EFFECT_MODEL_IDS,
    presetKey: 'name',
    howTo: 'Upload a photo and pick a one-click look: 3D figurine, cyberpunk, 1980s, cartoon and more.',
    name: 'Photo Effects',
    description: 'One-click looks and styles for any photo',
    icon: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 3l1.8 4.7L18.5 9.5l-4.7 1.8L12 16l-1.8-4.7L5.5 9.5l4.7-1.8z"/><path d="M19 15l.9 2.1L22 18l-2.1.9L19 21l-.9-2.1L16 18l2.1-.9z"/></svg>',
    hasPrompt: false,
  },
  {
    id: 'qwen-image-edit-plus-lora',
    slug: 'change-angle',
    models: ANGLE_MODEL_IDS,
    howTo: 'Upload a photo and re-shoot it from a new angle: rotate, move closer, look up or down.',
    name: 'Change Angle',
    description: 'Re-shoot a photo from a different camera angle',
    icon: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M23 7l-7 5 7 5V7z"/><rect x="1" y="5" width="15" height="14" rx="2"/></svg>',
    hasPrompt: false,
  },
  {
    id: 'ideogram-character',
    slug: 'character-reference',
    models: CHARACTER_MODEL_IDS,
    sourceLabel: 'Reference image',
    howTo: 'Upload a person, product or style, then describe a new scene to put it in.',
    name: 'Character & Reference',
    description: 'Keep the same person, product or style in new scenes',
    icon: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M20 21v-2a4 4 0 00-4-4H8a4 4 0 00-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>',
    hasPrompt: true,
    promptRequired: true,
    promptPlaceholder: 'Describe the new scene, e.g. "standing on a beach at sunset"...',
    promptMessage: 'Describe the scene you want the reference placed in.',
  },
];

/** Bundled model definition for a tool, shaped like the live API schema. */
/** Request fields that carry images (not user settings). */
function isImageField(key, field) {
  if (String(field?.field || '').toLowerCase() === 'image') return true;
  return /_url$|_urls$|^images?_list$|^reference_images$|^image$/.test(String(key || '').toLowerCase());
}

const PROMPT_KEYS = new Set(['prompt', 'scene_description']);
// native_audio is a video-only switch that some shared schemas carry along.
const HIDDEN_KEYS = new Set(['native_audio']);
const SIZE_KEYS = new Set(['width', 'height']);

/**
 * Settings for a model, from its definition in src/lib/models.js. A tool's
 * hand-written controls win for the tool's own model; other models use the
 * schema alone.
 */
export function getSchemaControls(tool, modelId = tool.id) {
  if (tool.local) return []; // free on-device tools list their own controls only
  const properties = getModelSpec(modelId)?.inputs || {};
  const covered = modelId === tool.id ? new Set((tool.controls || []).map(c => c.key)) : new Set();
  const controls = [];
  for (const [key, field] of Object.entries(properties)) {
    if (covered.has(key) || PROMPT_KEYS.has(key) || HIDDEN_KEYS.has(key) || isImageField(key, field)) continue;
    const label = field.title || key.replace(/_/g, ' ');
    if (Array.isArray(field.enum)) {
      const type = key === tool.presetKey ? 'preset' : 'select';
      controls.push({ type, key, label, options: field.enum, default: field.default ?? field.enum[0] });
    } else if (field.type === 'boolean') {
      controls.push({ type: 'toggle', key, label, default: !!field.default });
    } else if (['number', 'integer', 'int'].includes(field.type)) {
      const min = field.minValue ?? field.minimum;
      const max = field.maxValue ?? field.maximum;
      const bounded = Number.isFinite(min) && Number.isFinite(max);
      if (bounded && !SIZE_KEYS.has(key)) {
        controls.push({ type: 'range', key, label, min, max, step: field.step || 1, default: field.default ?? min });
      } else {
        controls.push({ type: 'number', key, label, min: min ?? 0, max: max ?? 4096, step: field.step || 1, default: field.default ?? min ?? 0 });
      }
    } else if (field.type === 'string') {
      controls.push({ type: 'text', key, label, placeholder: field.description || '' });
    }
  }
  return controls;
}

export function getEditToolBySlug(slug) {
  return EDIT_TOOLS.find(tool => tool.slug === slug) || null;
}

// Free on-device tools from the Free Image Editing Engine (src/lib/freeImageEdit/tools.js), shaped like
// the tools above so the same studio view runs them. They are listed in their own "Free tools" section.
export const FREE_STUDIO_TOOLS = FREE_ENGINE_TOOLS.map(t => ({
  id: t.slug, slug: t.slug, name: t.name, description: t.description, howTo: t.howTo, controls: t.controls,
  local: true, free: true, group: t.group, iconSvg: t.icon, hasPrompt: false,
  // A second picture some free tools need (e.g. Background Studio's own background); `showWhen` limits it to the modes that use it.
  ...(t.secondary ? { secondary: { key: 'secondary', hint: t.secondary.hint || '', ...t.secondary } } : {}),
}));
export function getFreeToolBySlug(slug) {
  return FREE_STUDIO_TOOLS.find(tool => tool.slug === slug) || null;
}

/** First missing input for a tool, or null when it can run. */
/** Does a `showWhen: { key, in | notIn }` rule hold for these control values? (No rule = always.) */
export function showWhenHolds(rule, values = {}) {
  if (!rule) return true;
  const v = values[rule.key];
  const has = (list) => list.some((x) => x === v || String(x) === String(v));
  if (Array.isArray(rule.in)) return has(rule.in);
  if (Array.isArray(rule.notIn)) return !has(rule.notIn);
  return true;
}

export function validateEditInputs(tool, { sourceUrl, secondaryUrl, hasPaintedMask, prompt, modelId, values }) {
  if (!sourceUrl) return 'Upload a source image first.';
  if (tool.id === 'ai-object-eraser') {
    if (!hasPaintedMask && !secondaryUrl) return 'Paint over the object you want removed (or upload a mask).';
  } else if (tool.secondary && !tool.secondary.optional && !secondaryUrl && showWhenHolds(tool.secondary.showWhen, values)) {
    return `Upload the ${tool.secondary.label.toLowerCase()}.`;
  }
  const promptKey = getModelSpec(modelId || tool.id)?.promptKey;
  if (promptKey && tool.promptRequired && !String(prompt || '').trim()) {
    return promptKey === 'scene_description' ? 'Describe the product scene.' : (tool.promptMessage || 'Describe the edit you want.');
  }
  return null;
}

function readToolFromUrl() {
  try {
    const slug = new URLSearchParams(window.location.search).get('tool');
    return getEditToolBySlug(slug) || getFreeToolBySlug(slug) || getEditAppBySlug(slug);
  } catch {
    return null;
  }
}

const BATCH_SLUG = 'batch';
function isBatchInUrl() {
  try { return new URLSearchParams(window.location.search).get('tool') === BATCH_SLUG; } catch { return false; }
}
function setBatchInUrl(on) {
  setToolInUrl(on ? { slug: BATCH_SLUG } : null);
}

function setToolInUrl(tool) {
  try {
    const params = new URLSearchParams(window.location.search);
    if (tool) params.set('tool', tool.slug);
    else params.delete('tool');
    const query = params.toString();
    const legacyHash = window.location.hash.startsWith('#/') ? window.location.hash : '';
    const next = `${window.location.pathname}${query ? `?${query}` : ''}${legacyHash}`;
    if (next !== `${window.location.pathname}${window.location.search}${window.location.hash}`) {
      window.history.pushState({ editTool: tool?.slug || null }, '', next);
    }
  } catch { /* ignore */ }
}

const BTN_GHOST = 'text-xs font-bold px-3 py-2 rounded-xl border border-white/10 bg-white/5 text-white/80 hover:text-white hover:bg-white/10 transition-colors';
const PANEL = 'bg-white/[0.03] border border-white/5 rounded-2xl p-4 flex flex-col gap-3';
const LABEL = 'text-[11px] font-bold text-secondary uppercase tracking-wider';

// `embed` is the no-spend preview shown inside the Edit Studio guide page (/edit-preview?tool=app-...):
// the real tool UI, but no sign-in, no price lookups and no generation.
export function EditStudio({ embed = false } = {}) {
  const container = document.createElement('div');
  if (embed) container.dataset.embed = 'true';
  container.className = 'w-full h-full flex flex-col bg-app-bg overflow-y-auto relative';
  mountStudioChrome(container, { currentRoute: 'edit' });

  let activeTool = null;
  let source = null;     // { url, assetId }
  let extras = [];       // more reference images: [{ url, assetId }]
  let activeModelId = null;
  let cameraWidget = null; // set while an app with the 3D camera control is open
  let secondary = null;  // { url, assetId }
  let resultUrl = null;
  let resultKind = 'image';
  let inFlight = false;
  const runs = [];
  let runId = 0;

  // ── Gallery view ───────────────────────────────────────────────────────
  const galleryView = document.createElement('div');
  galleryView.className = 'px-4 md:px-8 pt-6 pb-10';
  galleryView.dataset.editView = 'gallery';
  galleryView.appendChild(createStudioHeader('edit', 'Edit Studio', '16 AI editing tools: remove objects, backgrounds, reframe, effects and more', 'mb-5'));
  // Video Pages on the tool gallery too (the tool view has its own in its header; only one view shows at a time).
  const galleryActions = document.createElement('div');
  galleryActions.className = 'flex mb-5';
  galleryActions.appendChild(createStudioVideoPagesButton({ studioId: 'edit', getResult: () => resultUrl || '', getAsset: () => ({ type: resultKind }) }));
  galleryView.appendChild(galleryActions);

  const toolGrid = document.createElement('div');
  toolGrid.className = 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4';
  toolGrid.dataset.editToolGrid = 'true';
  // One gallery card. Built-in tools use data-edit-tool, muapi apps use data-edit-app.
  function buildToolCard(tool) {
    const card = document.createElement('button');
    card.type = 'button';
    if (tool.isApp) card.dataset.editApp = tool.slug; else if (tool.free) card.dataset.editFreeTool = tool.slug; else card.dataset.editTool = tool.slug;
    card.setAttribute('aria-label', `Open ${tool.name}`);
    card.className = 'text-left bg-white/[0.03] border border-white/5 rounded-2xl overflow-hidden hover:bg-white/[0.06] hover:border-primary/40 hover:-translate-y-0.5 transition-all group focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary';
    const thumbWrapper = document.createElement('div');
    thumbWrapper.className = 'thumb-hero relative aspect-video bg-white/5 overflow-hidden';
    thumbWrapper.innerHTML = '<div class="thumb-skeleton absolute inset-0"></div>';
    const thumbSrc = tool.thumbnail || getToolThumbnail(tool.id);
    if (!thumbSrc && tool.iconSvg) {
      thumbWrapper.querySelector('.thumb-skeleton')?.remove();
      const iconBox = document.createElement('div');
      iconBox.className = 'absolute inset-0 flex items-center justify-center text-primary/80 group-hover:text-primary transition-colors bg-gradient-to-br from-white/[0.06] to-transparent';
      iconBox.innerHTML = tool.iconSvg.replace('width="20" height="20"', 'width="40" height="40"');
      thumbWrapper.appendChild(iconBox);
    }
    if (tool.local) {
      const freeChip = document.createElement('span');
      freeChip.dataset.freeChip = 'true';
      freeChip.className = 'absolute top-2 left-2 text-[10px] font-black rounded px-2 py-0.5 text-black bg-primary';
      freeChip.textContent = 'FREE';
      thumbWrapper.appendChild(freeChip);
    }
    if (thumbSrc) thumbWrapper.appendChild(createThumbnailImg(thumbSrc, tool.name, 'absolute inset-0 w-full h-full object-cover group-hover:scale-105 transition-transform duration-500'));
    if (tool.isApp) {
      const kind = document.createElement('span');
      kind.dataset.appKind = tool.outputKind;
      kind.className = `absolute top-2 left-2 text-[10px] font-black rounded px-2 py-0.5 text-white ${tool.outputKind === 'video' ? 'bg-blue-500/85' : 'bg-emerald-600/85'}`;
      kind.textContent = tool.outputKind === 'video' ? 'VIDEO' : 'IMAGE';
      thumbWrapper.appendChild(kind);
    }
    const openChip = document.createElement('span');
    openChip.className = 'absolute bottom-2 right-2 text-[10px] font-black bg-primary text-black rounded-full px-2.5 py-1 opacity-0 group-hover:opacity-100 transition-opacity';
    openChip.textContent = 'Open studio →';
    thumbWrapper.appendChild(openChip);
    const info = document.createElement('div');
    info.className = 'p-3';
    const name = document.createElement('div');
    name.className = 'text-sm font-bold text-white group-hover:text-primary transition-colors';
    name.textContent = tool.name;
    const desc = document.createElement('div');
    desc.className = 'text-[11px] text-muted mt-0.5';
    desc.textContent = tool.description;
    info.append(name, desc);
    card.append(thumbWrapper, info);
    card.onclick = () => openTool(tool);
    return card;
  }
  EDIT_TOOLS.forEach(tool => toolGrid.appendChild(buildToolCard(tool)));
  galleryView.appendChild(toolGrid);

  // ── Free tools (on-device) ───────────────────────────────────────────
  const freeSection = document.createElement('section');
  freeSection.dataset.editFreeSection = 'true';
  freeSection.className = 'mt-10';
  freeSection.innerHTML = '<h2 class="text-lg font-black text-white">Free tools</h2><p class="text-xs text-muted mt-0.5">Run on your own device: no credits, no API key, nothing uploaded.</p>';
  const editorCard = document.createElement('button');
  editorCard.type = 'button';
  editorCard.dataset.openPhotoEditor = 'card';
  editorCard.setAttribute('aria-label', 'Open the SmartVid Photo Editor');
  editorCard.className = 'mt-4 w-full text-left flex items-center gap-4 bg-white/[0.03] border border-primary/30 rounded-2xl p-4 hover:bg-white/[0.06] hover:border-primary/60 transition-all';
  editorCard.innerHTML = '<span class="shrink-0 text-[10px] font-black rounded px-2 py-0.5 text-black bg-primary">FREE</span><span class="flex-1"><span class="block text-sm font-bold text-white">SmartVid Photo Editor</span><span class="block text-[11px] text-muted mt-0.5">Layers, masks, blend modes, brushes, text, shapes, collage, effects, undo/redo, save projects and export, all on your device.</span></span><span class="text-xs font-black text-primary">Open →</span>';
  editorCard.onclick = () => openLayeredEditor(null);
  freeSection.appendChild(editorCard);
  const batchCard = document.createElement('button');
  batchCard.type = 'button';
  batchCard.dataset.editBatch = 'card';
  batchCard.setAttribute('aria-label', 'Open Batch: run one free tool over many pictures');
  batchCard.className = 'mt-3 w-full text-left flex items-center gap-4 bg-white/[0.03] border border-primary/30 rounded-2xl p-4 hover:bg-white/[0.06] hover:border-primary/60 transition-all';
  batchCard.innerHTML = '<span class="shrink-0 text-[10px] font-black rounded px-2 py-0.5 text-black bg-primary">FREE</span><span class="flex-1"><span class="block text-sm font-bold text-white">Batch</span><span class="block text-[11px] text-muted mt-0.5">Resize, convert, colour-grade or clean the metadata of many pictures at once (JPG, PNG, WebP, TIFF, PSD), then download them all as a ZIP.</span></span><span class="text-xs font-black text-primary">Open →</span>';
  batchCard.onclick = () => openBatch();
  freeSection.appendChild(batchCard);
  [...new Set(FREE_STUDIO_TOOLS.map(t => t.group))].forEach(groupName => {
    const head = document.createElement('h3');
    head.className = 'mt-5 mb-2 text-[11px] font-black uppercase tracking-wider text-secondary';
    head.textContent = groupName;
    const grid = document.createElement('div');
    grid.className = toolGrid.className;
    FREE_STUDIO_TOOLS.filter(t => t.group === groupName).forEach(tool => grid.appendChild(buildToolCard(tool)));
    freeSection.append(head, grid);
  });
  galleryView.appendChild(freeSection);

  // ── Apps (muapi Studio apps) ───────────────────────────────────────────
  const CHIP_ON = 'bg-primary/20 text-primary border-primary/30';
  const CHIP_OFF = 'bg-white/5 text-secondary border-white/10 hover:bg-white/10';
  const appGroups = getEditAppGroups();
  if (appGroups.length) {
    const appsSection = document.createElement('section');
    appsSection.dataset.editAppsSection = 'true';
    appsSection.className = 'mt-10';
    const appsHead = document.createElement('div');
    appsHead.className = 'mb-4';
    appsHead.innerHTML = '<h2 class="text-lg font-black text-white">Apps</h2><p class="text-xs text-muted mt-0.5"></p>';
    appsHead.querySelector('p').textContent = `${EDIT_APPS.length} one-click effects and video apps, each with its own styles and advanced controls`;
    const appsBar = document.createElement('div');
    appsBar.className = 'flex flex-col md:flex-row md:items-center gap-3 mb-5';
    const appSearch = document.createElement('input');
    appSearch.type = 'search';
    appSearch.placeholder = 'Search apps…';
    appSearch.setAttribute('aria-label', 'Search apps');
    appSearch.dataset.appSearch = 'true';
    appSearch.className = 'w-full md:w-64 bg-white/5 border border-white/10 rounded-xl px-3 py-2 text-sm text-white placeholder:text-muted focus:outline-none focus:border-primary/50';
    const chipRow = document.createElement('div');
    chipRow.className = 'flex gap-2 overflow-x-auto pb-1';
    appsBar.append(appSearch, chipRow);
    appsSection.append(appsHead, appsBar);

    let appFilter = null;
    const groupEls = [];
    const emptyApps = document.createElement('p');
    emptyApps.className = 'hidden text-sm text-muted py-6';
    emptyApps.textContent = 'No apps match your search.';

    const chipButtons = [];
    const addChip = (key, label) => {
      const chip = document.createElement('button');
      chip.type = 'button';
      chip.dataset.appFilter = key ?? 'all';
      chip.textContent = label;
      chip.onclick = () => { appFilter = key; refreshApps(); };
      chipRow.appendChild(chip);
      chipButtons.push({ key, chip });
    };
    addChip(null, 'All apps');
    appGroups.forEach(g => addChip(g.key, g.label));

    appGroups.forEach(group => {
      const wrap = document.createElement('div');
      wrap.className = 'mb-8';
      wrap.dataset.appGroup = group.key;
      const h = document.createElement('h3');
      h.className = 'text-sm font-black text-white mb-3';
      h.innerHTML = '<span></span> <span class="text-muted font-bold"></span>';
      h.children[0].textContent = group.label;
      h.children[1].textContent = String(group.apps.length);
      const grid = document.createElement('div');
      grid.className = 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4';
      const cards = group.apps.map(app => {
        const card = buildToolCard(app);
        card.dataset.search = `${app.name} ${app.description}`.toLowerCase();
        grid.appendChild(card);
        return card;
      });
      wrap.append(h, grid);
      appsSection.appendChild(wrap);
      groupEls.push({ key: group.key, wrap, cards });
    });
    appsSection.appendChild(emptyApps);

    function refreshApps() {
      const q = appSearch.value.trim().toLowerCase();
      let any = false;
      groupEls.forEach(({ key, wrap, cards }) => {
        const inFilter = appFilter === null || appFilter === key;
        let shown = 0;
        cards.forEach(card => {
          const match = inFilter && (!q || card.dataset.search.includes(q));
          card.classList.toggle('hidden', !match);
          if (match) shown++;
        });
        wrap.classList.toggle('hidden', shown === 0);
        if (shown) any = true;
      });
      emptyApps.classList.toggle('hidden', any);
      chipButtons.forEach(({ key, chip }) => {
        const on = key === appFilter;
        chip.setAttribute('aria-pressed', String(on));
        chip.className = `px-3 py-1.5 rounded-lg text-xs font-bold border whitespace-nowrap transition-all ${on ? CHIP_ON : CHIP_OFF}`;
      });
    }
    appSearch.oninput = refreshApps;
    refreshApps();
    galleryView.appendChild(appsSection);
  }
  container.appendChild(galleryView);

  // ── Tool studio view ───────────────────────────────────────────────────
  const studioView = document.createElement('div');
  studioView.className = 'hidden px-4 md:px-8 pt-6 pb-10 flex-col gap-5';
  studioView.dataset.editView = 'studio';

  const studioTop = document.createElement('div');
  studioTop.className = 'flex flex-col md:flex-row md:items-center gap-4';
  const backBtn = document.createElement('button');
  backBtn.type = 'button';
  backBtn.className = `${BTN_GHOST} self-start`;
  backBtn.textContent = '← All tools';
  backBtn.onclick = () => closeTool();
  const titleWrap = document.createElement('div');
  titleWrap.className = 'flex items-center gap-3 min-w-0 flex-1';
  const titleThumb = document.createElement('img');
  titleThumb.alt = '';
  titleThumb.className = 'hidden sm:block w-20 h-12 rounded-lg object-cover border border-white/10';
  const titleText = document.createElement('div');
  titleText.className = 'min-w-0';
  const toolTitle = document.createElement('h1');
  toolTitle.className = 'text-xl font-black text-white';
  const toolHowTo = document.createElement('p');
  toolHowTo.className = 'text-xs text-muted';
  const freeBadge = document.createElement('span');
  freeBadge.className = 'hidden mt-1 w-fit rounded-md border border-primary/40 bg-primary/10 px-2 py-0.5 text-[10px] font-bold text-primary';
  freeBadge.textContent = 'Free · runs on your device · no credits';
  titleText.append(toolTitle, toolHowTo, freeBadge);
  titleWrap.append(titleThumb, titleText);
  const switchLabel = document.createElement('label');
  switchLabel.className = 'flex items-center gap-2 text-xs text-muted';
  switchLabel.innerHTML = '<span class="whitespace-nowrap">Switch tool</span>';
  const toolSwitch = document.createElement('select');
  toolSwitch.className = 'bg-white/5 border border-white/10 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-primary/50';
  toolSwitch.setAttribute('aria-label', 'Switch tool');
  EDIT_TOOLS.forEach(tool => {
    const option = document.createElement('option');
    option.value = tool.slug;
    option.textContent = tool.name;
    toolSwitch.appendChild(option);
  });
  [...new Set(FREE_STUDIO_TOOLS.map(t => t.group))].forEach(groupName => {
    const optgroup = document.createElement('optgroup');
    optgroup.label = `Free · ${groupName}`;
    FREE_STUDIO_TOOLS.filter(t => t.group === groupName).forEach(tool => {
      const option = document.createElement('option');
      option.value = tool.slug;
      option.textContent = tool.name;
      optgroup.appendChild(option);
    });
    toolSwitch.appendChild(optgroup);
  });
  getEditAppGroups().forEach(group => {
    const optgroup = document.createElement('optgroup');
    optgroup.label = `Apps · ${group.label}`;
    group.apps.forEach(app => {
      const option = document.createElement('option');
      option.value = app.slug;
      option.textContent = app.name;
      optgroup.appendChild(option);
    });
    toolSwitch.appendChild(optgroup);
  });
  toolSwitch.onchange = () => openTool(getEditToolBySlug(toolSwitch.value) || getFreeToolBySlug(toolSwitch.value) || getEditAppBySlug(toolSwitch.value));
  switchLabel.appendChild(toolSwitch);
  studioTop.append(backBtn, titleWrap, switchLabel);
  if (embed) { backBtn.classList.add('hidden'); switchLabel.classList.add('hidden'); }
  studioView.appendChild(studioTop);

  const studioGrid = document.createElement('div');
  studioGrid.className = 'grid grid-cols-1 lg:grid-cols-[minmax(320px,420px)_1fr] gap-5 items-start';
  const leftCol = document.createElement('div');
  leftCol.className = 'flex flex-col gap-4';
  const rightCol = document.createElement('div');
  rightCol.className = 'flex flex-col gap-4 lg:sticky lg:top-4';
  studioGrid.append(leftCol, rightCol);
  studioView.appendChild(studioGrid);
  container.appendChild(studioView);

  // Model picker (tools that offer more than one model).
  const modelPanel = document.createElement('div');
  modelPanel.className = `${PANEL} hidden`;
  const modelLabel = document.createElement('label');
  modelLabel.className = LABEL;
  modelLabel.textContent = 'Model';
  modelLabel.htmlFor = 'edit-model-select';
  const modelSelect = document.createElement('select');
  modelSelect.id = 'edit-model-select';
  modelSelect.className = 'w-full bg-white/5 border border-white/10 rounded-xl px-3 py-2.5 text-sm text-white focus:outline-none focus:border-primary/50 transition-colors';
  const modelNote = document.createElement('p');
  modelNote.className = 'text-[11px] leading-relaxed text-muted';
  modelPanel.append(modelLabel, modelSelect, modelNote);
  modelSelect.onchange = () => applyModel(modelSelect.value);
  leftCol.appendChild(modelPanel);

  // Source image. Created and mounted before any other picker so "Use in
  // studio" from the Library lands here (earliest mounted picker wins).
  const sourcePanel = document.createElement('div');
  sourcePanel.className = PANEL;
  const sourceLabel = document.createElement('div');
  sourceLabel.className = LABEL;
  sourceLabel.textContent = 'Source image';
  const sourceRow = document.createElement('div');
  sourceRow.className = 'flex items-center gap-3';
  const sourceHint = document.createElement('span');
  sourceHint.className = 'text-sm text-muted';
  sourceHint.textContent = 'Upload the image to edit';
  const sourcePrompt = () => (activeTool?.sourceLabel ? 'Upload the reference image' : 'Upload the image to edit');
  sourcePanel.append(sourceLabel, sourceRow);
  leftCol.appendChild(sourcePanel);

  const picker = createUploadPicker({
    anchorContainer: container,
    muapiStudio: true,
    studioId: 'edit-studio',
    acceptVideo: false,
    acceptDocuments: false,
    onSelect: ({ url, assetId }) => setSource(url ? { url, assetId: assetId || null } : null),
    onClear: () => setSource(null),
    onFilePreview: (file) => {
      const preview = URL.createObjectURL(file);
      showBefore(preview);
      if (cameraWidget) cameraWidget.setImage(preview);
      sourceHint.textContent = `Uploading ${file.name}…`;
    },
  });
  sourceRow.appendChild(picker.trigger);
  container.appendChild(picker.panel);

  const pexelsBtn = document.createElement('button');
  pexelsBtn.type = 'button';
  pexelsBtn.title = 'Browse stock photos from Pexels';
  pexelsBtn.setAttribute('aria-label', 'Browse stock photos from Pexels');
  pexelsBtn.className = 'w-10 h-10 shrink-0 rounded-xl border transition-all flex items-center justify-center bg-white/5 border-white/10 hover:bg-white/10 hover:border-primary/40 group';
  pexelsBtn.innerHTML = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" class="text-secondary group-hover:text-primary"><circle cx="12" cy="12" r="10"/><polygon points="16.24 7.76 14.12 14.12 7.76 16.24 9.88 9.88 16.24 7.76"/></svg>';
  pexelsBtn.onclick = async () => {
    const { browsePexelsImages } = await import('../lib/studioPexels.js');
    browsePexelsImages({
      title: 'Select Photo to Edit',
      studioName: 'Edit Studio',
      button: pexelsBtn,
      onRemove: () => picker.clear(),
      onSelect: (asset) => {
        const url = asset.src?.large || asset.src?.original || asset.url;
        if (url) setSource({ url, assetId: null });
      },
    });
  };
  const sourceClear = document.createElement('button');
  sourceClear.type = 'button';
  sourceClear.className = 'hidden ml-auto text-xs font-bold text-red-400 hover:text-red-300';
  sourceClear.textContent = 'Remove';
  sourceClear.onclick = () => { picker.reset(); setSource(null); };
  sourceRow.append(pexelsBtn, sourceHint, sourceClear);

  // PSD / TIFF / HEIC: the shared upload picker only takes browser-native formats, so these open here:
  // decoded on this device and used as the source as a PNG.
  // Free tools run on this device, so their pictures never go through the shared uploader (which stores the
  // file in the Asset Library / MuAPI and needs sign-in). A browser-readable picture is used as is; PSD, TIFF
  // and HEIC are decoded here first.
  async function localImageBlob(file) {
    try { const bmp = await createImageBitmap(file); bmp.close?.(); return file; } catch { /* not browser-readable */ }
    const { decodeAnyImage } = await import('../lib/freeImageEdit/importFormats.js');
    const { canvasToBlob } = await import('../lib/freeImageEdit/canvasOps.js');
    const decoded = await decodeAnyImage(file);
    const png = await canvasToBlob(decoded, 'image/png');
    decoded.close?.();
    return png;
  }
  const specialInput = document.createElement('input');
  specialInput.type = 'file';
  specialInput.accept = 'image/*,.psd,.psb,.tif,.tiff,.heic,.heif';
  specialInput.className = 'hidden';
  specialInput.dataset.specialFormatInput = 'true';
  const specialBtn = document.createElement('button');
  specialBtn.type = 'button';
  specialBtn.dataset.openSpecialFormat = 'true';
  specialBtn.className = 'hidden w-fit text-[11px] font-bold text-primary hover:underline';
  specialBtn.textContent = 'Use a file from this device (not uploaded; also PSD, TIFF, HEIC)…';
  specialBtn.onclick = () => specialInput.click();
  specialInput.onchange = async () => {
    const file = specialInput.files && specialInput.files[0];
    specialInput.value = '';
    if (!file) return;
    try {
      sourceHint.textContent = `Opening ${file.name}…`;
      const png = await localImageBlob(file);
      picker.reset();
      setSource({ url: URL.createObjectURL(png), assetId: null });
      sourceHint.textContent = `${file.name} opened`;
    } catch (err) {
      sourceHint.textContent = sourcePrompt();
      showError(err?.message || 'This file could not be opened.');
    }
  };
  // Photo info (EXIF) for the Remove Metadata tool: what is in the picture before it is cleaned.
  const metaInfo = document.createElement('div');
  metaInfo.dataset.metaInfo = 'true';
  metaInfo.className = 'hidden rounded-xl border border-white/10 bg-white/[0.03] p-3 text-xs text-white/80';
  let metaToken = 0;
  function renderMetaInfo(summary, removedText) {
    metaInfo.innerHTML = '';
    const head = document.createElement('div');
    head.className = 'font-bold text-white mb-1';
    head.textContent = removedText ? 'Found in the original photo' : 'Hidden info in this photo';
    metaInfo.appendChild(head);
    if (!summary.fields.length) {
      const none = document.createElement('div');
      none.textContent = 'No location, camera or date information found.';
      metaInfo.appendChild(none);
    }
    summary.fields.forEach(f => {
      const row = document.createElement('div');
      row.className = 'flex justify-between gap-3';
      const k = document.createElement('span');
      k.className = 'text-muted';
      k.textContent = f.label;
      const v = document.createElement('span');
      v.className = `text-right ${f.label === 'GPS location' ? 'text-amber-300 font-bold' : ''}`;
      v.textContent = f.value;
      row.append(k, v);
      metaInfo.appendChild(row);
    });
    if (removedText) {
      const done = document.createElement('div');
      done.className = 'mt-2 font-bold text-emerald-400';
      done.dataset.metaRemoved = 'true';
      done.textContent = removedText;
      metaInfo.appendChild(done);
    }
    metaInfo.classList.remove('hidden');
  }
  async function refreshMetaInfo() {
    const token = ++metaToken;
    if (activeTool?.slug !== 'remove-metadata' || !source?.url) { metaInfo.classList.add('hidden'); return; }
    try {
      const { readExif, summarizeMetadata } = await import('../lib/freeImageEdit/metadata.js');
      const res = await fetch(source.url);
      const tags = await readExif(await res.blob());
      if (token === metaToken) renderMetaInfo(summarizeMetadata(tags));
    } catch {
      if (token === metaToken) metaInfo.classList.add('hidden');
    }
  }
  sourcePanel.append(specialBtn, specialInput, metaInfo);

  // More reference images, for models that accept several (Nano Banana 2 takes 14).
  const extrasPanel = document.createElement('div');
  extrasPanel.className = `${PANEL} hidden`;
  const extrasLabel = document.createElement('div');
  extrasLabel.className = LABEL;
  const extrasRow = document.createElement('div');
  extrasRow.className = 'flex items-center gap-3';
  const extrasHint = document.createElement('span');
  extrasHint.className = 'text-sm text-muted';
  extrasHint.textContent = 'Optional';
  const extrasGrid = document.createElement('div');
  extrasGrid.className = 'hidden grid grid-cols-4 gap-2';
  extrasPanel.append(extrasLabel, extrasRow, extrasGrid);
  leftCol.appendChild(extrasPanel);

  function renderExtras() {
    extrasGrid.innerHTML = '';
    extrasGrid.classList.toggle('hidden', extras.length === 0);
    extrasHint.textContent = extras.length ? `${extras.length} added` : 'Optional';
    extras.forEach((item, index) => {
      const cell = document.createElement('div');
      cell.className = 'relative';
      const img = document.createElement('img');
      img.src = item.url;
      img.alt = '';
      img.className = 'w-full h-16 object-cover rounded-lg border border-white/10';
      cell.appendChild(img);
      cell.appendChild(createMediaRemoveButton(() => {
        extras = extras.filter((_, i) => i !== index);
        renderExtras();
      }));
      extrasGrid.appendChild(cell);
    });
  }

  const extrasPicker = createUploadPicker({
    anchorContainer: container,
    muapiStudio: true,
    studioId: 'edit-studio',
    acceptVideo: false,
    acceptDocuments: false,
    maxImages: 2,
    onSelect: ({ assets }) => {
      extras = (assets || []).map(a => ({ url: a.url, assetId: a.assetId || null }));
      renderExtras();
    },
    onClear: () => { extras = []; renderExtras(); },
  });
  extrasRow.append(extrasPicker.trigger, extrasHint);
  container.appendChild(extrasPicker.panel);

  // Remove Object: paint the mask on the source image.
  const maskPanel = document.createElement('div');
  maskPanel.className = `${PANEL} hidden`;
  const maskLabel = document.createElement('div');
  maskLabel.className = LABEL;
  maskLabel.textContent = 'Select what to remove';
  const maskEmpty = document.createElement('p');
  maskEmpty.className = 'text-[11px] text-muted';
  maskEmpty.textContent = 'Upload a source image, then paint over the object.';
  const maskPainter = createMaskPainter({ onChange: () => {} });
  maskPainter.element.classList.add('hidden');
  maskPanel.append(maskLabel, maskEmpty, maskPainter.element);
  leftCol.appendChild(maskPanel);

  // The tool's second image (outfit, face, logo, or an uploaded mask).
  const secondaryPanel = document.createElement('div');
  secondaryPanel.className = `${PANEL} hidden`;
  const secondaryLabel = document.createElement('div');
  secondaryLabel.className = LABEL;
  const secondaryHelp = document.createElement('p');
  secondaryHelp.className = 'text-[11px] text-muted';
  const secondaryRow = document.createElement('div');
  secondaryRow.className = 'flex items-center gap-3';
  const secondaryPreview = document.createElement('img');
  secondaryPreview.alt = '';
  secondaryPreview.className = 'hidden w-16 h-16 rounded-lg object-cover border border-white/10';
  const secondaryHint = document.createElement('span');
  secondaryHint.className = 'text-sm text-muted';
  secondaryHint.textContent = 'Not uploaded yet';
  const secondaryClear = document.createElement('button');
  secondaryClear.type = 'button';
  secondaryClear.className = 'hidden ml-auto text-xs font-bold text-red-400 hover:text-red-300';
  secondaryClear.textContent = 'Remove';
  secondaryPanel.append(secondaryLabel, secondaryHelp, secondaryRow);
  leftCol.appendChild(secondaryPanel);

  const secondaryPicker = createUploadPicker({
    anchorContainer: container,
    muapiStudio: true,
    studioId: 'edit-studio',
    acceptVideo: false,
    acceptDocuments: false,
    onSelect: ({ url, assetId }) => setSecondary(url ? { url, assetId: assetId || null } : null),
    onClear: () => setSecondary(null),
  });
  // Video inputs for muapi apps (e.g. a video to swap a face into). Created after the image pickers.
  const secondaryVideoPicker = createUploadPicker({
    anchorContainer: container,
    muapiStudio: true,
    studioId: 'edit-studio',
    acceptVideo: true,
    acceptDocuments: false,
    onSelect: ({ url, assetId }) => setSecondary(url ? { url, assetId: assetId || null, kind: 'video' } : null),
    onClear: () => setSecondary(null),
  });
  secondaryVideoPicker.trigger.classList.add('hidden');
  // Free tools: the second picture also stays on this device (no upload, no sign-in).
  const secondaryLocalInput = document.createElement('input');
  secondaryLocalInput.type = 'file';
  secondaryLocalInput.accept = 'image/*,.psd,.psb,.tif,.tiff,.heic,.heif';
  secondaryLocalInput.className = 'hidden';
  secondaryLocalInput.dataset.secondaryLocalInput = 'true';
  const secondaryLocalBtn = document.createElement('button');
  secondaryLocalBtn.type = 'button';
  secondaryLocalBtn.dataset.secondaryLocal = 'true';
  secondaryLocalBtn.className = 'hidden w-fit text-[11px] font-bold text-primary hover:underline';
  secondaryLocalBtn.textContent = 'Use a file from this device (not uploaded)…';
  secondaryLocalBtn.onclick = () => secondaryLocalInput.click();
  secondaryLocalInput.onchange = async () => {
    const file = secondaryLocalInput.files && secondaryLocalInput.files[0];
    secondaryLocalInput.value = '';
    if (!file) return;
    try {
      const blob = await localImageBlob(file);
      secondaryPicker.reset();
      setSecondary({ url: URL.createObjectURL(blob), assetId: null });
    } catch (err) { showError(err?.message || 'This file could not be opened.'); }
  };
  secondaryRow.append(secondaryPicker.trigger, secondaryVideoPicker.trigger, secondaryPreview, secondaryHint, secondaryClear);
  secondaryPanel.append(secondaryLocalBtn, secondaryLocalInput);
  container.appendChild(secondaryPicker.panel);
  container.appendChild(secondaryVideoPicker.panel);

  // A video source (apps such as Video Background Remover). Hidden unless the open app needs one.
  const videoPicker = createUploadPicker({
    anchorContainer: container,
    muapiStudio: true,
    studioId: 'edit-studio',
    acceptVideo: true,
    acceptDocuments: false,
    onSelect: ({ url, assetId }) => setSource(url ? { url, assetId: assetId || null, kind: 'video' } : null),
    onClear: () => setSource(null),
    onFilePreview: (file) => {
      showVideoSource(URL.createObjectURL(file));
      sourceHint.textContent = `Uploading ${file.name}…`;
    },
  });
  videoPicker.trigger.classList.add('hidden');
  sourceRow.insertBefore(videoPicker.trigger, pexelsBtn);
  container.appendChild(videoPicker.panel);
  secondaryClear.onclick = () => { secondaryPicker.reset(); secondaryVideoPicker.reset(); setSecondary(null); };

  // Prompt (shown for models that take one).
  const promptPanel = document.createElement('div');
  promptPanel.className = `${PANEL} hidden`;
  const promptLabel = document.createElement('label');
  promptLabel.className = LABEL;
  promptLabel.textContent = 'Prompt';
  const promptField = document.createElement('textarea');
  promptField.rows = 3;
  promptField.className = 'w-full bg-white/5 border border-white/10 rounded-xl px-4 py-3 text-white text-sm placeholder:text-muted focus:outline-none focus:border-primary/50 transition-colors resize-y';
  promptField.setAttribute('aria-label', 'Edit prompt');
  promptPanel.append(promptLabel, promptField);
  leftCol.appendChild(promptPanel);
  promptField.addEventListener('input', () => { if (activeTool?.isApp) refreshAppCost(); });

  // Settings.
  const settingsPanel = document.createElement('div');
  settingsPanel.className = `${PANEL} hidden`;
  const settingsLabel = document.createElement('div');
  settingsLabel.className = LABEL;
  settingsLabel.textContent = 'Settings';
  const controlsContainer = document.createElement('div');
  controlsContainer.className = 'w-full flex flex-col gap-3';
  settingsPanel.append(settingsLabel, controlsContainer);
  leftCol.appendChild(settingsPanel);
  // Any setting change re-prices an app (duration, resolution, ...).
  controlsContainer.addEventListener('change', () => { if (activeTool?.isApp) refreshAppCost(); });
  controlsContainer.addEventListener('input', () => { if (activeTool?.isApp) refreshAppCost(); });

  // Apply + progress.
  const editBtn = document.createElement('button');
  editBtn.type = 'button';
  editBtn.className = 'w-full bg-primary text-black py-3 rounded-xl font-black text-sm hover:shadow-glow transition-all disabled:opacity-50';
  editBtn.textContent = 'Apply Edit';
  const formError = document.createElement('div');
  formError.className = 'hidden text-xs text-red-400 bg-red-400/10 border border-red-400/20 rounded-xl p-3';
  formError.setAttribute('role', 'alert');
  const progressContainer = document.createElement('div');
  progressContainer.className = 'hidden w-full flex-col gap-2';
  const progressBar = document.createElement('div');
  progressBar.className = 'w-full bg-white/10 rounded-full h-2 overflow-hidden';
  const progressFill = document.createElement('div');
  progressFill.className = 'h-full bg-primary rounded-full transition-all duration-300 w-0';
  const progressText = document.createElement('span');
  progressText.className = 'text-xs text-muted text-center';
  progressBar.appendChild(progressFill);
  progressContainer.append(progressBar, progressText);
  const cancelBtn = document.createElement('button');
  cancelBtn.type = 'button';
  cancelBtn.className = 'hidden w-full bg-white/5 border border-white/10 text-red-400 font-bold py-2 rounded-xl hover:bg-white/10 transition-all';
  cancelBtn.textContent = 'Cancel';
  // Preview only: says why Generate does nothing here and links to the real studio.
  const embedNote = document.createElement('div');
  embedNote.dataset.embedNote = 'true';
  embedNote.className = 'rounded-xl border border-primary/40 bg-primary/10 px-3 py-2 text-xs text-white/90';
  embedNote.innerHTML = 'Live preview: nothing is generated here. <a data-embed-open class="font-bold underline text-primary" target="_top" rel="noopener">Open this in Edit Studio</a> to try it.';
  function flashEmbedNote(scroll = false) {
    embedNote.classList.remove('hidden');
    const link = embedNote.querySelector('[data-embed-open]');
    if (link && activeTool) link.href = `/?tool=${encodeURIComponent(activeTool.slug)}#/edit`;
    if (scroll) embedNote.scrollIntoView?.({ block: 'nearest' }); // only after a click, never on load
  }
  leftCol.append(formError, editBtn, ...(embed ? [embedNote] : []), progressContainer, cancelBtn);

  // ── Preview ────────────────────────────────────────────────────────────
  const previewPanel = document.createElement('div');
  previewPanel.className = PANEL;
  const previewHead = document.createElement('div');
  previewHead.className = 'flex items-center justify-between gap-2';
  const previewLabel = document.createElement('div');
  previewLabel.className = LABEL;
  previewLabel.textContent = 'Preview';
  const viewToggle = document.createElement('div');
  viewToggle.className = 'hidden flex gap-1 bg-white/5 rounded-lg p-0.5';
  const viewButtons = {};
  for (const [id, label] of [['compare', 'Compare'], ['before', 'Before'], ['after', 'After']]) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.dataset.view = id;
    btn.textContent = label;
    btn.onclick = () => setCompareMode(id);
    viewButtons[id] = btn;
    viewToggle.appendChild(btn);
  }
  // Video Pages stays in the always-visible header (before a first edit it opens with your latest creation or the upload chooser).
  const headTools = document.createElement('div');
  headTools.className = 'flex items-center gap-2';
  headTools.append(viewToggle, createStudioVideoPagesButton({ studioId: 'edit', getResult: () => resultUrl || '', getAsset: () => ({ type: resultKind }) }));
  previewHead.append(previewLabel, headTools);

  const stage = document.createElement('div');
  stage.className = 'relative w-full min-h-[320px] lg:min-h-[460px] rounded-xl bg-black/40 border border-white/5 overflow-hidden flex items-center justify-center';
  const emptyState = document.createElement('div');
  emptyState.className = 'flex flex-col items-center gap-3 p-8 text-center';
  const emptyThumb = document.createElement('img');
  emptyThumb.alt = '';
  emptyThumb.className = 'w-56 max-w-full rounded-xl border border-white/10 opacity-80';
  const emptyText = document.createElement('p');
  emptyText.className = 'text-sm text-muted';
  emptyText.textContent = 'Upload an image to start. Your before/after preview appears here.';
  emptyState.append(emptyThumb, emptyText);

  const compareBox = document.createElement('div');
  compareBox.className = 'hidden relative w-full select-none';
  const beforeImg = document.createElement('img');
  beforeImg.alt = 'Before';
  beforeImg.className = 'block w-full max-h-[70vh] object-contain';
  const afterLayer = document.createElement('div');
  afterLayer.className = 'absolute inset-0';
  const afterImg = document.createElement('img');
  afterImg.alt = 'After';
  afterImg.className = 'w-full h-full object-contain';
  afterLayer.appendChild(afterImg);
  const divider = document.createElement('div');
  divider.className = 'absolute top-0 bottom-0 w-0.5 bg-primary shadow-[0_0_12px_rgba(34,211,238,0.9)] pointer-events-none';
  const beforeTag = document.createElement('span');
  beforeTag.className = 'absolute top-2 left-2 text-[10px] font-black bg-black/70 text-white rounded px-2 py-0.5';
  beforeTag.textContent = 'BEFORE';
  const afterTag = document.createElement('span');
  afterTag.className = 'absolute top-2 right-2 text-[10px] font-black bg-primary text-black rounded px-2 py-0.5';
  afterTag.textContent = 'AFTER';
  const slider = document.createElement('input');
  slider.type = 'range';
  slider.min = '0';
  slider.max = '100';
  slider.value = '50';
  slider.setAttribute('aria-label', 'Before/after slider');
  slider.className = 'absolute inset-0 w-full h-full opacity-0 cursor-ew-resize';
  slider.oninput = () => applySlider();
  compareBox.append(beforeImg, afterLayer, divider, beforeTag, afterTag, slider);

  const runningState = document.createElement('div');
  runningState.className = 'hidden absolute inset-0 bg-black/60 flex flex-col items-center justify-center gap-3';
  runningState.innerHTML = '<div class="w-10 h-10 border-2 border-white/10 border-t-primary rounded-full animate-spin"></div><p class="text-sm font-bold text-white" data-running-text>Applying edit…</p>';
  const errorState = document.createElement('div');
  errorState.className = 'hidden absolute bottom-3 left-3 right-3 text-xs text-red-300 bg-red-500/15 border border-red-400/30 rounded-xl p-3';
  // Video preview (muapi apps that make or take a video).
  const videoBox = document.createElement('div');
  videoBox.className = 'hidden relative w-full flex items-center justify-center bg-black';
  videoBox.dataset.editVideoBox = 'true';
  const videoEl = document.createElement('video');
  videoEl.className = 'block w-full max-h-[70vh] object-contain';
  videoEl.controls = true;
  videoEl.loop = true;
  videoEl.muted = true;
  videoEl.playsInline = true;
  const videoTag = document.createElement('span');
  videoTag.className = 'absolute top-2 left-2 text-[10px] font-black bg-black/70 text-white rounded px-2 py-0.5 pointer-events-none';
  videoBox.append(videoEl, videoTag);
  stage.append(emptyState, compareBox, videoBox, runningState, errorState);

  const resultActions = document.createElement('div');
  resultActions.className = 'hidden flex flex-wrap gap-2';
  const downloadBtn = document.createElement('a');
  downloadBtn.className = 'flex-1 min-w-[120px] bg-primary text-black py-2.5 rounded-xl font-bold text-sm text-center hover:shadow-glow transition-all';
  downloadBtn.textContent = 'Download';
  downloadBtn.target = '_blank';
  downloadBtn.rel = 'noopener';
  downloadBtn.setAttribute('download', '');
  const regenBtn = document.createElement('button');
  regenBtn.type = 'button';
  regenBtn.className = `flex-1 min-w-[120px] ${BTN_GHOST}`;
  regenBtn.textContent = 'Generate Again';
  regenBtn.onclick = () => editBtn.click();
  const reuseBtn = document.createElement('button');
  reuseBtn.type = 'button';
  reuseBtn.className = `flex-1 min-w-[120px] ${BTN_GHOST}`;
  reuseBtn.textContent = 'Use result as new source';
  reuseBtn.onclick = () => {
    if (!resultUrl) return;
    picker.reset();
    setSource({ url: resultUrl, assetId: null });
    showToast('Result is now the source image', 'success');
  };
  const editorBtn = document.createElement('button');
  editorBtn.type = 'button';
  editorBtn.dataset.openPhotoEditor = 'result';
  editorBtn.className = `flex-1 min-w-[120px] ${BTN_GHOST}`;
  editorBtn.textContent = 'Open in SmartVid Photo Editor';
  editorBtn.onclick = () => { if (resultUrl) openLayeredEditor(resultUrl); };
  resultActions.append(downloadBtn, regenBtn, reuseBtn, editorBtn);

  const historyPanel = document.createElement('div');
  historyPanel.className = 'hidden flex flex-col gap-2';
  const historyLabel = document.createElement('div');
  historyLabel.className = LABEL;
  historyLabel.textContent = 'This session';
  const historyStrip = document.createElement('div');
  historyStrip.className = 'flex gap-2 overflow-x-auto pb-1';
  historyPanel.append(historyLabel, historyStrip);

  previewPanel.append(previewHead, stage, resultActions, historyPanel);
  rightCol.appendChild(previewPanel);

  // ── State updates ──────────────────────────────────────────────────────
  // A finished RESULT plays in the shared viewer; the SOURCE preview stays the plain element (and so does everything if
  // the viewer cannot start).
  let resultViewerHandle = null;
  function restorePlainVideo() {
    releaseResultViewer(resultViewerHandle);
    resultViewerHandle = null;
    if (videoEl.parentNode !== videoBox) { videoBox.textContent = ''; videoBox.append(videoEl, videoTag); }
    videoTag.classList.remove('hidden');
  }

  function hideVideoBox() {
    restorePlainVideo();
    try { videoEl.pause(); } catch { /* not playing */ }
    videoEl.removeAttribute('src');
    videoBox.classList.add('hidden');
  }

  function showVideo(url, tag) {
    restorePlainVideo();
    videoEl.src = url;
    videoTag.textContent = tag;
    emptyState.classList.add('hidden');
    compareBox.classList.add('hidden');
    videoBox.classList.remove('hidden');
    viewToggle.classList.add('hidden');
    errorState.classList.add('hidden');
    try { const played = videoEl.play(); if (played && played.catch) played.catch(() => {}); } catch { /* autoplay blocked or unsupported */ }
    if (tag === 'RESULT') {
      resultViewerHandle = upgradeResultVideo(videoEl, { url, label: 'Edited video', holderClass: 'w-full' });
      if (resultViewerHandle) videoTag.classList.add('hidden'); // the viewer has its own tool row; the tag would sit on top of it
    }
  }

  function showVideoSource(url) {
    resultUrl = null;
    resultActions.classList.add('hidden');
    showVideo(url, 'SOURCE VIDEO');
  }

  function showBefore(url) {
    hideVideoBox();
    beforeImg.src = url;
    resultUrl = null;
    emptyState.classList.add('hidden');
    compareBox.classList.remove('hidden');
    afterLayer.classList.add('hidden');
    divider.classList.add('hidden');
    afterTag.classList.add('hidden');
    beforeTag.classList.remove('hidden');
    slider.classList.add('hidden');
    viewToggle.classList.add('hidden');
    resultActions.classList.add('hidden');
    errorState.classList.add('hidden');
  }

  function showEmpty() {
    hideVideoBox();
    beforeImg.removeAttribute('src');
    resultUrl = null;
    emptyState.classList.remove('hidden');
    compareBox.classList.add('hidden');
    viewToggle.classList.add('hidden');
    resultActions.classList.add('hidden');
    errorState.classList.add('hidden');
  }

  // Open the full layered Photo Editor (layers, masks, brushes, text, collage…) on a picture. When the user
  // clicks "Use this image", the result becomes this studio's source.
  async function openLayeredEditor(imageUrl) {
    try {
      const { openPhotoEditor } = await import('./photo-editor/index.js');
      openPhotoEditor({
        imageUrl,
        title: 'SmartVid Photo Editor',
        onDone: ({ blob }) => {
          const url = URL.createObjectURL(blob);
          if (!activeTool) { showToast('Saved. Open a tool to keep editing.', 'success'); return; }
          picker.reset();
          setSource({ url, assetId: null });
          showToast('Edited image is now the source', 'success');
        },
      });
    } catch (err) {
      console.error('[EditStudio] Photo Editor failed to open:', err);
      showToast('Could not open the SmartVid Photo Editor', 'error');
    }
  }

  function setSource(next) {
    source = next;
    formError.classList.add('hidden');
    if (activeTool?.isApp) refreshAppCost();
    if (next?.url) {
      if (cameraWidget) cameraWidget.setImage(next.kind === 'video' ? null : next.url);
      sourceHint.textContent = next.kind === 'video' ? 'Video ready' : 'Image ready';
      sourceClear.classList.remove('hidden');
      if (next.kind === 'video') showVideoSource(next.url); else showBefore(next.url);
    } else {
      if (cameraWidget) cameraWidget.setImage(null);
      sourceHint.textContent = sourcePrompt();
      sourceClear.classList.add('hidden');
      showEmpty();
    }
    refreshMetaInfo();
    if (activeTool?.id === 'ai-object-eraser') {
      maskPainter.setImage(next?.url || null);
      maskPainter.element.classList.toggle('hidden', !next?.url);
      maskEmpty.classList.toggle('hidden', !!next?.url);
    }
  }

  function setSecondary(next) {
    secondary = next;
    formError.classList.add('hidden');
    if (activeTool?.isApp) refreshAppCost();
    if (next?.url) {
      if (next.kind === 'video') {
        secondaryPreview.classList.add('hidden');
        secondaryPreview.removeAttribute('src');
      } else {
        secondaryPreview.src = next.url;
        secondaryPreview.classList.remove('hidden');
      }
      secondaryHint.textContent = next.kind === 'video' ? 'Video ready' : 'Uploaded';
      secondaryClear.classList.remove('hidden');
    } else {
      secondaryPreview.classList.add('hidden');
      secondaryPreview.removeAttribute('src');
      secondaryHint.textContent = 'Not uploaded yet';
      secondaryClear.classList.add('hidden');
    }
  }

  function applySlider() {
    const pct = Number(slider.value);
    afterLayer.style.clipPath = `inset(0 0 0 ${pct}%)`;
    divider.style.left = `${pct}%`;
  }

  function setCompareMode(mode) {
    for (const [id, btn] of Object.entries(viewButtons)) {
      const active = id === mode;
      btn.setAttribute('aria-pressed', String(active));
      btn.className = `text-[10px] font-bold rounded-md px-2 py-1 ${active ? 'text-black bg-primary' : 'text-white hover:text-primary'}`;
    }
    if (!resultUrl) return;
    const compare = mode === 'compare';
    afterLayer.classList.toggle('hidden', mode === 'before');
    afterLayer.style.clipPath = compare ? `inset(0 0 0 ${slider.value}%)` : 'none';
    divider.classList.toggle('hidden', !compare);
    slider.classList.toggle('hidden', !compare);
    beforeTag.classList.toggle('hidden', mode === 'after');
    afterTag.classList.toggle('hidden', mode === 'before');
    if (compare) applySlider();
  }

  function showResult(url, beforeUrl, kind = 'image') {
    resultUrl = url;
    resultKind = kind;
    reuseBtn.classList.toggle('hidden', kind === 'video');
    editorBtn.classList.toggle('hidden', kind === 'video' || /\.svg(\?|$)/i.test(url));
    if (kind === 'video') {
      showVideo(url, 'RESULT');
      resultActions.classList.remove('hidden');
      downloadBtn.href = url;
      previewLabel.textContent = 'Result';
      return;
    }
    hideVideoBox();
    downloadBtn.setAttribute('download', '');
    beforeImg.src = beforeUrl || url;
    afterImg.src = url;
    emptyState.classList.add('hidden');
    compareBox.classList.remove('hidden');
    errorState.classList.add('hidden');
    viewToggle.classList.remove('hidden');
    resultActions.classList.remove('hidden');
    downloadBtn.href = url;
    previewLabel.textContent = 'Result';
    slider.value = '50';
    setCompareMode(beforeUrl ? 'compare' : 'after');
  }

  function addToHistory(url, beforeUrl, kind = 'image') {
    runs.unshift({ url, beforeUrl, kind, tool: activeTool?.name });
    historyPanel.classList.toggle('hidden', runs.length < 2);
    historyStrip.innerHTML = '';
    runs.forEach(item => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.title = item.tool || 'Result';
      btn.className = 'w-16 h-16 shrink-0 rounded-lg overflow-hidden border border-white/10 hover:border-primary';
      let img;
      if (item.kind === 'video') {
        img = document.createElement('video');
        img.src = item.url;
        img.muted = true;
        img.preload = 'metadata';
      } else {
        img = document.createElement('img');
        img.src = item.url;
        img.alt = '';
      }
      img.className = 'w-full h-full object-cover';
      btn.appendChild(img);
      btn.onclick = () => showResult(item.url, item.beforeUrl, item.kind);
      historyStrip.appendChild(btn);
    });
  }

  function showError(message) {
    formError.textContent = message;
    formError.classList.remove('hidden');
  }

  function updateProgress(percent, message) {
    if (percent === null) {
      progressContainer.classList.add('hidden');
      progressContainer.classList.remove('flex');
      runningState.classList.add('hidden');
      return;
    }
    progressFill.style.width = `${percent}%`;
    progressText.textContent = message || `Processing... ${Math.round(percent)}%`;
    progressContainer.classList.remove('hidden');
    progressContainer.classList.add('flex');
  }

  // ── Opening / closing tools ────────────────────────────────────────────
  function renderControls(tool, modelId = tool.id) {
    cameraWidget = null;
    controlsContainer.innerHTML = '';
    const handWritten = modelId === tool.id ? (tool.controls || []) : [];
    const controls = [...handWritten, ...getSchemaControls(tool, modelId)];
    controls.forEach(ctrl => {
      const factory = CONTROL_FACTORIES[ctrl.type];
      if (!factory) return;
      const el = factory(ctrl);
      el.dataset.controlWrap = ctrl.key;
      if (ctrl.showWhen) el._showWhen = ctrl.showWhen;
      controlsContainer.appendChild(el);
    });
    settingsPanel.classList.toggle('hidden', controls.length === 0);
    settingsLabel.textContent = 'Settings';
    refreshShowWhen();
  }

  // A control with `showWhen: { key, in: [...] }` (or `notIn`) is visible only while another control has such a value.
  function refreshShowWhenIn(root) {
    const wraps = [...root.querySelectorAll('[data-control-wrap]')].filter(w => w._showWhen);
    if (!wraps.length) return;
    const values = readValuesFrom(root);
    const matches = (list, v) => list.some(x => x === v || String(x) === String(v));
    wraps.forEach(w => {
      const { key, in: inList, notIn } = w._showWhen;
      const v = values[key];
      const visible = inList ? matches(inList, v) : !matches(notIn || [], v);
      w.classList.toggle('hidden', !visible);
    });
  }
  function refreshShowWhen() {
    refreshShowWhenIn(controlsContainer);
    // a second picture that only some modes need (Background Studio's "Your image")
    const rule = activeTool?.secondary?.showWhen;
    if (rule) secondaryPanel.classList.toggle('hidden', !showWhenHolds(rule, readValuesFrom(controlsContainer)));
  }
  ['input', 'change'].forEach(evt => controlsContainer.addEventListener(evt, refreshShowWhen));
  controlsContainer.addEventListener('click', () => setTimeout(refreshShowWhen, 0));

  // ── muapi apps ───────────────────────────────────────────────────────────
  let applyingPreset = false;

  // Choosing a preset that carries slider values (e.g. Angles) moves the sliders to match.
  function applyPresetValues(tool, label) {
    const values = tool.presetValues?.[label];
    if (!values) return;
    applyingPreset = true;
    try {
      for (const [key, value] of Object.entries(values)) {
        const input = controlsContainer.querySelector(`[data-control-key="adj_${key}"]`);
        if (!input) continue;
        input.value = value;
        input.dispatchEvent(new Event('input', { bubbles: true }));
      }
    } finally { applyingPreset = false; }
  }

  // Moving a slider by hand switches the preset back to "Custom", like muapi's Studio.
  function markPresetCustom() {
    if (applyingPreset) return;
    const hidden = controlsContainer.querySelector('input[data-control-key="style_preset"]');
    if (!hidden || hidden.value === 'Custom') return;
    const custom = controlsContainer.querySelector('[data-preset="Custom"]');
    if (custom) { hidden.value = 'Custom'; custom.click(); }
  }

  function renderAppControls(tool) {
    cameraWidget = null;
    controlsContainer.innerHTML = '';
    tool.controls.forEach(ctrl => {
      const control = ctrl.type === 'preset' ? { ...ctrl, onSelect: (label) => { applyPresetValues(tool, label); refreshAppCost(); } } : ctrl;
      const factory = CONTROL_FACTORIES[ctrl.type];
      if (factory) controlsContainer.appendChild(factory(control));
    });
    controlsContainer.querySelectorAll('input[type="range"]').forEach(range => range.addEventListener('input', markPresetCustom));
    if (cameraWidget) { cameraWidget.bind(controlsContainer); cameraWidget.setImage(source?.kind === 'video' ? null : source?.url || null); }
    settingsPanel.classList.toggle('hidden', tool.controls.length === 0);
    settingsLabel.textContent = tool.controls.some(c => c.type === 'range') ? 'Adjustments & controls' : 'Settings';
  }

  let appLabel = null;
  let costTimer = null;
  const idleLabel = () => appLabel || 'Apply Edit';

  function setApplyLabel(tool, cost, approx) {
    const price = cost === null || cost === undefined ? '' : ` (${approx ? '≈ ' : ''}${formatAppCost(cost)})`;
    appLabel = `Generate${price}`;
    if (!inFlight) editBtn.textContent = appLabel;
  }

  // The price on the button: the app's default price straight away, then muapi's own estimate
  // for the settings currently chosen (best effort; the default stays if it can't be priced).
  function refreshAppCost() {
    const tool = activeTool;
    if (!tool?.isApp) return;
    setApplyLabel(tool, tool.defaultCostUsd, true);
    if (embed) return; // preview: the default price only, no request to the pricing proxy
    clearTimeout(costTimer);
    if (typeof muapi.calculateDynamicCost !== 'function') return;
    costTimer = setTimeout(async () => {
      try {
        const { style_preset, adjustments, params } = splitAppControlValues(readControlValues());
        const payload = { ...params };
        if (tool.hasPrompt) payload.prompt = buildAppPrompt(tool, { style_preset, adjustments, extra: promptField.value });
        // Some models are priced by the length of the media (e.g. per second of video), so the
        // estimate needs the same files the run will send, like muapi's own Studio does.
        if (source?.url) payload[tool.primary.param] = source.url;
        if (tool.secondary && secondary?.url) payload[tool.secondary.param] = secondary.url;
        const res = await muapi.calculateDynamicCost(tool.model, payload);
        const cost = Number(res?.cost ?? res?.data?.cost);
        // A zero or missing answer means "could not price this", not "free": keep the default price.
        if (activeTool === tool && Number.isFinite(cost) && cost > 0) setApplyLabel(tool, cost, false);
      } catch { /* keep the default price */ }
    }, 400);
  }

  // Which controls the open app needs: prompt box, extra image, video pickers.
  function applyApp(tool) {
    activeModelId = null;
    modelPanel.classList.add('hidden');
    extrasPanel.classList.add('hidden');
    promptPanel.classList.toggle('hidden', !tool.hasPrompt);
    promptLabel.textContent = 'Prompt refinement (optional)';
    promptField.placeholder = 'Anything specific you want in the result…';
    renderAppControls(tool);
    refreshAppCost();
  }

  // Fill the Model dropdown (grouped by maker) for tools that offer several.
  function buildModelSelect(tool) {
    const ids = tool.models || [];
    modelPanel.classList.toggle('hidden', ids.length < 2);
    modelSelect.innerHTML = '';
    if (ids.length < 2) return;
    const groups = new Map();
    ids.forEach(id => {
      const info = getModelInfo(id);
      if (!groups.has(info.group)) groups.set(info.group, []);
      groups.get(info.group).push(info);
    });
    groups.forEach((items, group) => {
      const parent = groups.size > 1 ? Object.assign(document.createElement('optgroup'), { label: group }) : modelSelect;
      items.forEach(info => {
        const option = document.createElement('option');
        option.value = info.id;
        option.textContent = info.label;
        parent.appendChild(option);
      });
      if (parent !== modelSelect) modelSelect.appendChild(parent);
    });
  }

  // The studio adapts to the chosen model: prompt, how many images, settings.
  function applyModel(modelId) {
    const tool = activeTool;
    if (!tool) return;
    activeModelId = modelId;
    const spec = getModelSpec(modelId);
    const info = getModelInfo(modelId);
    if (modelSelect.value !== modelId) modelSelect.value = modelId;
    modelNote.textContent = info.note;

    const promptKey = spec?.promptKey || null;
    promptPanel.classList.toggle('hidden', !promptKey);
    promptField.placeholder = tool.promptPlaceholder || 'Describe the edit...';
    promptLabel.textContent = promptKey === 'scene_description' ? 'Scene description' : 'Prompt';

    const moreImages = Math.max(0, (spec?.maxImages || 1) - 1);
    extrasPanel.classList.toggle('hidden', moreImages < 1);
    if (moreImages >= 1) {
      extrasLabel.textContent = `More reference images (up to ${moreImages})`;
      extrasPicker.setMaxImages(Math.max(1, moreImages));
      if (extras.length > moreImages) {
        extras = extras.slice(0, moreImages);
        renderExtras();
      }
    }
    renderControls(tool, modelId);
  }

  function showTool(tool) {
    batchView?.close();
    activeTool = tool;
    toolSwitch.value = tool.slug;
    toolTitle.textContent = tool.name;
    toolHowTo.textContent = tool.howTo || tool.description;
    const thumb = tool.thumbnail || getToolThumbnail(tool.id);
    titleThumb.src = thumb || '';
    emptyThumb.src = thumb || '';
    titleThumb.classList.toggle('sm:block', !!thumb);
    emptyThumb.classList.toggle('hidden', !thumb);
    previewLabel.textContent = 'Preview';

    const wantsVideoSource = !!tool.isApp && tool.primary.type === 'video';
    sourceLabel.textContent = tool.isApp ? tool.primary.label : (tool.sourceLabel || 'Source image');
    // A source from the previous tool only carries over when it is the right kind of file.
    if (tool.isApp && source && (source.kind === 'video') !== wantsVideoSource) { picker.reset(); videoPicker.reset(); source = null; }
    picker.trigger.classList.toggle('hidden', wantsVideoSource);
    videoPicker.trigger.classList.toggle('hidden', !wantsVideoSource);
    pexelsBtn.classList.toggle('hidden', wantsVideoSource);
    if (!source?.url) sourceHint.textContent = tool.isApp ? (wantsVideoSource ? 'Upload the video' : 'Upload your photo') : sourcePrompt();

    // Extra reference images start empty for each tool.
    extrasPicker.reset();
    extras = [];
    renderExtras();

    // Second image.
    secondaryPicker.reset();
    secondaryVideoPicker.reset();
    setSecondary(null);
    secondaryPanel.classList.toggle('hidden', !tool.secondary);
    const secondaryIsVideo = !!tool.isApp && tool.secondary?.type === 'video';
    secondaryPicker.trigger.classList.toggle('hidden', secondaryIsVideo);
    secondaryVideoPicker.trigger.classList.toggle('hidden', !secondaryIsVideo);
    if (tool.secondary) {
      const alreadyOptional = /optional/i.test(tool.secondary.label);
      secondaryLabel.textContent = tool.isApp && !tool.secondary.required && !alreadyOptional ? `${tool.secondary.label} (optional)` : tool.secondary.label;
      secondaryHelp.textContent = tool.secondary.hint || '';
    }

    // Mask painting.
    const isEraser = tool.id === 'ai-object-eraser';
    maskPanel.classList.toggle('hidden', !isEraser);
    if (isEraser) {
      maskPainter.setImage(source?.url || null);
      maskPainter.element.classList.toggle('hidden', !source?.url);
      maskEmpty.classList.toggle('hidden', !!source?.url);
    }

    // Apps list their controls first and the prompt box after (like muapi's Studio); tools keep their order.
    if (tool.isApp) settingsPanel.after(promptPanel); else settingsPanel.before(promptPanel);
    emptyText.textContent = tool.isApp
      ? `Upload ${wantsVideoSource ? 'your video' : 'your photo'} to start. Your ${tool.outputKind === 'video' ? 'video' : 'result'} appears here.`
      : 'Upload an image to start. Your before/after preview appears here.';
    if (tool.isApp) {
      applyApp(tool);
    } else {
      appLabel = null;
      clearTimeout(costTimer);
      editBtn.textContent = 'Apply Edit';
      if (tool.free) {
        activeModelId = tool.id;
        renderControls(tool, tool.id);
      } else {
        buildModelSelect(tool);
        applyModel(tool.id);
      }
      if (tool.local) {
        // On-device tool: no paid model to pick, no prompt, no extra reference images.
        modelPanel.classList.add('hidden');
        promptPanel.classList.add('hidden');
        extrasPanel.classList.add('hidden');
      }
    }
    freeBadge.classList.toggle('hidden', !tool.local);
    specialBtn.classList.toggle('hidden', !tool.local);
    secondaryLocalBtn.classList.toggle('hidden', !(tool.local && tool.secondary));
    refreshMetaInfo();
    formError.classList.add('hidden');
    updateProgress(null);
    if (source?.url) showBefore(source.url); else showEmpty();

    galleryView.classList.add('hidden');
    studioView.classList.remove('hidden');
    studioView.classList.add('flex');
    container.scrollTop = 0;
  }

  // ── Batch view (one free tool over many pictures) ───────────────────────
  let batchView = null;
  function openBatch(push = true) {
    if (!batchView) {
      batchView = createBatchView({ mountControls: mountToolControls, onBack: closeBatch, toast: (message, type) => showToast(message, type) });
      container.appendChild(batchView.element);
    }
    activeTool = null;
    galleryView.classList.add('hidden');
    studioView.classList.add('hidden');
    studioView.classList.remove('flex');
    batchView.open();
    container.scrollTop = 0;
    if (push) setBatchInUrl(true);
  }
  function closeBatch() {
    batchView?.close();
    showGallery();
    setBatchInUrl(false);
  }

  function showGallery() {
    batchView?.close();
    activeTool = null;
    studioView.classList.add('hidden');
    studioView.classList.remove('flex');
    galleryView.classList.remove('hidden');
    container.scrollTop = 0;
  }

  function openTool(tool) {
    if (!tool) return;
    showTool(tool);
    setToolInUrl(tool);
  }

  function closeTool() {
    showGallery();
    setToolInUrl(null);
  }

  const onPopState = () => {
    if (!container.isConnected) return;
    if (isBatchInUrl()) { openBatch(false); return; }
    const tool = readToolFromUrl();
    if (tool) showTool(tool); else showGallery();
  };
  window.addEventListener('popstate', onPopState);
  container.cleanup = () => { window.removeEventListener('popstate', onPopState); batchView?.destroy(); releaseResultViewer(resultViewerHandle); resultViewerHandle = null; };

  // ── Apply ──────────────────────────────────────────────────────────────
  let progressPoll = null;
  let localAbort = null;
  cancelBtn.onclick = () => {
    runId++;
    localAbort?.abort();
    if (progressPoll) { clearInterval(progressPoll); progressPoll = null; }
    updateProgress(null);
    editBtn.disabled = false;
    editBtn.textContent = idleLabel();
    cancelBtn.classList.add('hidden');
    inFlight = false;
  };

  editBtn.onclick = async () => {
    if (embed) { flashEmbedNote(true); return; } // preview: never generate, never ask to sign in
    if (!activeTool || inFlight) return;
    const tool = activeTool;
    if (tool.isApp) return runApp(tool);
    const problem = validateEditInputs(tool, {
      sourceUrl: source?.url,
      secondaryUrl: secondary?.url,
      hasPaintedMask: maskPainter.hasMask(),
      prompt: promptField.value,
      modelId: activeModelId,
      values: readValuesFrom(controlsContainer),
    });
    if (problem) { showError(problem); return; }

    // Free tools run on this device: no API key, no sign-in prompt, no credits.
    if (tool.local && isFreeEditTool(tool.slug)) return runLocal(tool);

    const apiKey = localStorage.getItem('muapi_key');
    if (!apiKey) { AuthModal(() => editBtn.click()); return; }

    inFlight = true;
    const myRun = ++runId;
    const cancelled = () => myRun !== runId;
    formError.classList.add('hidden');
    errorState.classList.add('hidden');
    editBtn.disabled = true;
    editBtn.innerHTML = '<span class="animate-spin inline-block mr-2">&#9711;</span> Processing...';
    runningState.classList.remove('hidden');
    updateProgress(0, 'Starting...');
    if (progressPoll) clearInterval(progressPoll);
    progressPoll = setInterval(() => {
      const current = parseFloat(progressFill.style.width) || 0;
      const next = Math.min(current + Math.random() * 8 + 2, 90);
      updateProgress(next, `Processing... ${Math.round(next)}%`);
    }, 500);
    cancelBtn.classList.remove('hidden');
    const beforeUrl = source.url;
    const modelId = activeModelId || tool.id;
    const spec = getModelSpec(modelId);

    try {
      const params = { model: modelId };
      const { resolveMuapiMediaRef, resolveMuapiMediaRefs } = await import('../lib/muapiStudioMedia.js');

      // The first image is the source; the rest are extra references. Each
      // model takes them in its own request field (see getModelSpec).
      const imageRefs = [source, ...extras].filter(Boolean).slice(0, spec?.maxImages || 1);
      const images = await resolveMuapiMediaRefs(imageRefs.map(ref => ({ url: ref.url, assetId: ref.assetId })));
      if (spec?.sourceKey === 'images_list') params.images_list = images;
      else if (spec?.sourceKey === 'reference_images') params.reference_images = images;
      else params.image_url = images[0];

      if (tool.secondary && secondary?.url) {
        params[tool.secondary.key] = await resolveMuapiMediaRef({ url: secondary.url, assetId: secondary.assetId });
      } else if (tool.id === 'ai-object-eraser' && maskPainter.hasMask()) {
        const blob = await maskPainter.toBlob();
        if (!blob) throw new Error('Could not read the painted mask. Try painting again.');
        const { ingestStudioUpload } = await import('../lib/muapiStudioMedia.js');
        const file = new File([blob], `edit-mask-${Date.now()}.png`, { type: 'image/png' });
        const stored = await ingestStudioUpload(file, { studioId: 'edit-studio' });
        params.mask_image_url = await resolveMuapiMediaRef({ url: stored.url, assetId: stored.assetId });
      }

      const promptKey = spec?.promptKey || null;
      if (promptKey && promptField.value.trim()) {
        params[promptKey] = replaceTokensInPrompt(promptField.value.trim());
      }

      Object.assign(params, readControlValues());

      const result = await muapi.generateI2I(params);
      if (cancelled()) return;
      updateProgress(null);
      if (result?.url) {
        registerGeneration('edit', 'image', result.url, {
          prompt: params[promptKey || 'prompt'] || '', model: modelId, parameters: { tool: tool.slug },
        });
        addToHistory(result.url, beforeUrl);
        if (activeTool === tool) showResult(result.url, beforeUrl);
      } else {
        throw new Error('Edit completed, but no result image was returned. Please try again.');
      }
    } catch (err) {
      if (cancelled()) return;
      updateProgress(null);
      errorState.textContent = err.message || 'An unexpected error occurred';
      errorState.classList.remove('hidden');
    } finally {
      if (progressPoll) { clearInterval(progressPoll); progressPoll = null; }
      if (!cancelled()) {
        inFlight = false;
        editBtn.disabled = false;
        editBtn.textContent = idleLabel();
        cancelBtn.classList.add('hidden');
        runningState.classList.add('hidden');
      }
    }
  };

  // Run a free on-device tool (see src/lib/freeImageEdit): same progress / preview / history flow.
  async function runLocal(tool) {
    inFlight = true;
    const myRun = ++runId;
    const cancelled = () => myRun !== runId;
    const abort = new AbortController();
    localAbort = abort;
    formError.classList.add('hidden');
    errorState.classList.add('hidden');
    editBtn.disabled = true;
    editBtn.innerHTML = '<span class="animate-spin inline-block mr-2">&#9711;</span> Processing...';
    runningState.classList.remove('hidden');
    updateProgress(0, 'Starting...');
    cancelBtn.classList.remove('hidden');
    const beforeUrl = source.url;
    try {
      const maskBlob = tool.id === 'ai-object-eraser' && maskPainter.hasMask() ? await maskPainter.toBlob() : undefined;
      if (tool.id === 'ai-object-eraser' && !maskBlob && !secondary?.url) throw new Error('Paint over the object you want removed (or upload a mask).');
      const out = await runFreeEdit(tool.slug, {
        sourceUrl: source.url,
        secondaryUrl: secondary?.url,
        maskBlob,
        values: readControlValues(),
        signal: abort.signal,
        onProgress: ({ progress, message }) => { if (!cancelled()) updateProgress(Math.round(progress * 100), message); },
      });
      if (cancelled()) { URL.revokeObjectURL(out.url); return; }
      updateProgress(null);
      addToHistory(out.url, beforeUrl);
      if (activeTool === tool) {
        showResult(out.url, beforeUrl);
        downloadBtn.setAttribute('download', `${tool.slug}-${Date.now()}.${extForType(out.type)}`);
      }
      if (out.note) showToast(out.note, 'success');
      if (out.removed && activeTool === tool) renderMetaInfo(out.removed.before, out.removed.text);
    } catch (err) {
      if (cancelled()) return;
      updateProgress(null);
      errorState.textContent = err?.message || 'Something went wrong. Please try again.';
      errorState.classList.remove('hidden');
    } finally {
      if (!cancelled()) {
        inFlight = false;
        editBtn.disabled = false;
        editBtn.textContent = idleLabel();
        cancelBtn.classList.add('hidden');
        runningState.classList.add('hidden');
      }
    }
  }

  // Run a muapi app: the same upload / progress / preview flow as the tools, but the prompt is built
  // from the app's base text + chosen style + adjustments, and the call depends on the app's route.
  async function runApp(tool) {
    if (inFlight) return;
    const problem = validateAppInputs(tool, { primaryUrl: source?.url, secondaryUrl: secondary?.url });
    if (problem) { showError(problem); return; }

    const apiKey = localStorage.getItem('muapi_key');
    if (!apiKey) { AuthModal(() => editBtn.click()); return; }

    inFlight = true;
    const myRun = ++runId;
    const cancelled = () => myRun !== runId;
    formError.classList.add('hidden');
    errorState.classList.add('hidden');
    editBtn.disabled = true;
    editBtn.innerHTML = '<span class="animate-spin inline-block mr-2">&#9711;</span> Processing...';
    const runningText = runningState.querySelector('[data-running-text]');
    if (runningText) runningText.textContent = tool.outputKind === 'video' ? 'Creating your video…' : 'Generating…';
    runningState.classList.remove('hidden');
    updateProgress(0, 'Starting...');
    if (progressPoll) clearInterval(progressPoll);
    // Videos take longer, so the bar moves more slowly.
    const stepMax = tool.outputKind === 'video' ? 3 : 8;
    progressPoll = setInterval(() => {
      const current = parseFloat(progressFill.style.width) || 0;
      const next = Math.min(current + Math.random() * stepMax + 1, 90);
      updateProgress(next, `Processing... ${Math.round(next)}%`);
    }, 500);
    cancelBtn.classList.remove('hidden');
    const beforeUrl = source.kind === 'video' ? null : source.url;

    try {
      const { resolveMuapiMediaRef } = await import('../lib/muapiStudioMedia.js');
      const { style_preset, adjustments, params: controlParams } = splitAppControlValues(readControlValues());
      const params = { model: tool.model, ...controlParams };
      // The app's own settings. Some models' bundled schemas do not list them, so they are also passed
      // explicitly; the client only uses them for fields it has not already set.
      params.extraParams = { ...controlParams };
      params[tool.primary.param] = await resolveMuapiMediaRef({ url: source.url, assetId: source.assetId });
      if (tool.secondary && secondary?.url) {
        params[tool.secondary.param] = await resolveMuapiMediaRef({ url: secondary.url, assetId: secondary.assetId });
      }
      if (tool.hasPrompt) {
        params.prompt = replaceTokensInPrompt(buildAppPrompt(tool, { style_preset, adjustments, extra: promptField.value }));
      }

      const call = tool.route === 'i2i' ? muapi.generateI2I : tool.route === 'i2v' ? muapi.generateI2V : muapi.processV2V;
      const result = await call.call(muapi, params);
      if (cancelled()) return;
      updateProgress(null);
      if (result?.url) {
        registerGeneration('edit', tool.outputKind, result.url, {
          prompt: params.prompt || '', model: tool.model, parameters: { tool: tool.slug },
        });
        addToHistory(result.url, beforeUrl, tool.outputKind);
        if (activeTool === tool) showResult(result.url, beforeUrl, tool.outputKind);
      } else {
        throw new Error(`The ${tool.outputKind} finished, but no result file was returned. Please try again.`);
      }
    } catch (err) {
      if (cancelled()) return;
      updateProgress(null);
      errorState.textContent = err.message || 'An unexpected error occurred';
      errorState.classList.remove('hidden');
    } finally {
      if (progressPoll) { clearInterval(progressPoll); progressPoll = null; }
      if (!cancelled()) {
        inFlight = false;
        editBtn.disabled = false;
        editBtn.textContent = idleLabel();
        cancelBtn.classList.add('hidden');
        runningState.classList.add('hidden');
      }
    }
  }

  function readValuesFrom(root) {
    const values = {};
    root.querySelectorAll('[data-control-key]').forEach(el => {
      const key = el.dataset.controlKey;
      if (el.tagName === 'BUTTON') {
        values[key] = el.getAttribute('aria-pressed') === 'true';
      } else if (el.dataset.boolean) {
        values[key] = el.value === 'true';
      } else if (el.type === 'number' || el.type === 'range' || el.dataset.numeric) {
        if (el.value !== '') values[key] = parseFloat(el.value);
      } else if (String(el.value).trim() !== '') {
        values[key] = el.value;
      }
    });
    return values;
  }
  function readControlValues() { return readValuesFrom(controlsContainer); }

  // Render a tool's own controls into any container (the Batch view uses this) and read them back.
  function mountToolControls(target, tool) {
    (tool.controls || []).forEach(ctrl => {
      const factory = CONTROL_FACTORIES[ctrl.type];
      if (!factory || ctrl.type === 'camera3d') return;
      const node = factory(ctrl);
      node.dataset.controlWrap = ctrl.key;
      if (ctrl.showWhen) node._showWhen = ctrl.showWhen;
      target.appendChild(node);
    });
    const refresh = () => refreshShowWhenIn(target);
    ['input', 'change'].forEach(evt => target.addEventListener(evt, refresh));
    target.addEventListener('click', () => setTimeout(refresh, 0));
    refresh();
    return { read: () => readValuesFrom(target) };
  }

  // ── Control factories ──────────────────────────────────────────────────
  function fieldWrapper(control) {
    const wrapper = document.createElement('div');
    wrapper.className = 'flex flex-col gap-1.5';
    const label = document.createElement('label');
    label.className = LABEL;
    label.textContent = control.label;
    wrapper.appendChild(label);
    return { wrapper, label };
  }

  function createRangeControl(control) {
    const { wrapper } = fieldWrapper(control);
    const row = document.createElement('div');
    row.className = 'flex items-center gap-3';
    const range = document.createElement('input');
    range.type = 'range';
    range.min = control.min;
    range.max = control.max;
    range.step = control.step || 1;
    range.value = control.default;
    range.dataset.controlKey = control.key;
    range.dataset.default = String(control.default);
    range.setAttribute('aria-label', control.label);
    range.className = 'flex-1 accent-[#22d3ee]';
    const valueSpan = document.createElement('span');
    valueSpan.className = 'text-xs font-bold text-white w-12 text-right';
    const decimals = control.step && control.step < 1 ? (String(control.step).split('.')[1] || '').length : 0;
    const show = () => { valueSpan.textContent = `${Number(range.value).toFixed(decimals)}${control.unit || ''}`; };
    show();
    range.oninput = show;
    row.append(range, valueSpan);
    wrapper.appendChild(row);
    return wrapper;
  }

  function createSelectControl(control) {
    const { wrapper } = fieldWrapper(control);
    const select = document.createElement('select');
    select.className = 'w-full bg-white/5 border border-white/10 rounded-xl px-3 py-2 text-sm text-white focus:outline-none focus:border-primary/50 transition-colors';
    select.dataset.controlKey = control.key;
    select.setAttribute('aria-label', control.label);
    // A list of numbers (e.g. upscale factor 2, 4, 8) is sent as a number.
    if (control.options.every(opt => typeof opt === 'number')) select.dataset.numeric = '1';
    // A true/false choice (e.g. keep the audio track) is sent as a real boolean, not the text "true".
    if (control.options.every(opt => typeof opt === 'boolean')) select.dataset.boolean = '1';
    control.options.forEach(opt => {
      const option = document.createElement('option');
      option.value = opt;
      option.textContent = control.optionLabel ? control.optionLabel(opt) : opt;
      if (opt === control.default) option.selected = true;
      select.appendChild(option);
    });
    wrapper.appendChild(select);
    return wrapper;
  }

  function createNumberControl(control) {
    const { wrapper } = fieldWrapper(control);
    const numInput = document.createElement('input');
    numInput.type = 'number';
    numInput.min = control.min ?? 0;
    numInput.max = control.max ?? 999;
    numInput.step = control.step || 1;
    numInput.value = control.default;
    numInput.dataset.controlKey = control.key;
    numInput.setAttribute('aria-label', control.label);
    numInput.className = 'w-full bg-white/5 border border-white/10 rounded-xl px-3 py-2 text-sm text-white focus:outline-none focus:border-primary/50 transition-colors';
    wrapper.appendChild(numInput);
    return wrapper;
  }

  function createToggleControl(control) {
    const wrapper = document.createElement('div');
    wrapper.className = 'flex items-center justify-between';
    const label = document.createElement('span');
    label.className = LABEL;
    label.textContent = control.label;
    const toggle = document.createElement('button');
    toggle.type = 'button';
    toggle.dataset.controlKey = control.key;
    toggle.setAttribute('aria-label', control.label);
    const dot = document.createElement('span');
    toggle.appendChild(dot);
    const paint = (on) => {
      toggle.setAttribute('aria-pressed', String(on));
      toggle.className = `relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${on ? 'bg-primary' : 'bg-white/10'}`;
      dot.className = `inline-block h-4 w-4 rounded-full bg-white transition-transform ${on ? 'translate-x-6' : 'translate-x-1'}`;
    };
    paint(!!control.default);
    toggle.onclick = () => paint(toggle.getAttribute('aria-pressed') !== 'true');
    wrapper.append(label, toggle);
    return wrapper;
  }

  function createColorControl(control) {
    const { wrapper } = fieldWrapper(control);
    const row = document.createElement('div');
    row.className = 'flex items-center gap-3';
    const input = document.createElement('input');
    input.type = 'color';
    input.value = control.default || '#ffffff';
    input.className = 'h-10 w-14 cursor-pointer rounded-lg border border-white/10 bg-white/5 p-1';
    input.dataset.controlKey = control.key;
    input.setAttribute('aria-label', control.label);
    const hex = document.createElement('span');
    hex.className = 'text-xs text-muted font-mono';
    hex.textContent = input.value;
    input.addEventListener('input', () => { hex.textContent = input.value; });
    row.append(input, hex);
    wrapper.appendChild(row);
    return wrapper;
  }

  function createTextControl(control) {
    const { wrapper } = fieldWrapper(control);
    const textarea = document.createElement('textarea');
    if (control.default) textarea.value = control.default;
    textarea.placeholder = control.placeholder || '';
    textarea.className = 'w-full bg-white/5 border border-white/10 rounded-xl px-3 py-2 text-sm text-white focus:outline-none focus:border-primary/50 transition-colors resize-y';
    textarea.rows = 2;
    textarea.dataset.controlKey = control.key;
    textarea.setAttribute('aria-label', control.label);
    wrapper.appendChild(textarea);
    return wrapper;
  }

  // A grid of clickable presets (Photo Effects). The value lives in a hidden
  // input so it is read like any other setting.
  function createPresetControl(control) {
    const { wrapper } = fieldWrapper(control);
    const hidden = document.createElement('input');
    hidden.type = 'hidden';
    hidden.dataset.controlKey = control.key;
    hidden.value = control.default;
    const grid = document.createElement('div');
    grid.className = 'grid grid-cols-2 gap-2 max-h-72 overflow-y-auto pr-1';
    grid.setAttribute('role', 'listbox');
    grid.setAttribute('aria-label', control.label);
    const buttons = control.options.map(option => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.dataset.preset = option;
      btn.textContent = option;
      btn.setAttribute('role', 'option');
      btn.onclick = () => { select(option); if (control.onSelect) control.onSelect(option); };
      grid.appendChild(btn);
      return btn;
    });
    function select(option) {
      hidden.value = option;
      buttons.forEach(btn => {
        const active = btn.dataset.preset === option;
        btn.setAttribute('aria-selected', String(active));
        btn.className = `text-left text-xs font-bold rounded-xl border px-3 py-2 transition-colors ${
          active ? 'border-primary bg-primary/15 text-primary' : 'border-white/10 bg-white/5 text-white/80 hover:text-white hover:border-white/20'
        }`;
      });
    }
    select(control.default);
    wrapper.append(hidden, grid);
    return wrapper;
  }

  // A file picker whose chosen file is read as TEXT and becomes the control's value (e.g. a .cube LUT).
  function createFileControl(control) {
    const { wrapper } = fieldWrapper(control);
    const hidden = document.createElement('input');
    hidden.type = 'hidden';
    hidden.dataset.controlKey = control.key;
    const picker = document.createElement('input');
    picker.type = 'file';
    picker.accept = control.accept || '';
    picker.dataset.fileControl = control.key;
    picker.setAttribute('aria-label', control.label);
    picker.className = 'w-full text-xs text-white/80 file:mr-3 file:rounded-lg file:border-0 file:bg-white/10 file:px-3 file:py-2 file:text-xs file:font-bold file:text-white';
    const status = document.createElement('p');
    status.className = 'text-[11px] text-muted';
    status.textContent = 'No file chosen';
    picker.addEventListener('change', async () => {
      const file = picker.files && picker.files[0];
      if (!file) { hidden.value = ''; status.textContent = 'No file chosen'; hidden.dispatchEvent(new Event('change', { bubbles: true })); return; }
      try {
        hidden.value = await new Promise((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result));
          reader.onerror = () => reject(reader.error);
          reader.readAsText(file);
        });
        status.textContent = `${file.name} loaded`;
      } catch {
        hidden.value = '';
        status.textContent = `Could not read ${file.name}`;
      }
      hidden.dispatchEvent(new Event('change', { bubbles: true }));
    });
    wrapper.append(hidden, picker, status);
    return wrapper;
  }

  // The 3D camera control (Angles / Zooms). It is bound to the sliders after they are rendered.
  function createCameraControl(control) {
    cameraWidget = createCameraAngleControl({ label: control.label });
    return cameraWidget.element;
  }

  const CONTROL_FACTORIES = {
    camera3d: createCameraControl,
    preset: createPresetControl,
    range: createRangeControl,
    select: createSelectControl,
    number: createNumberControl,
    toggle: createToggleControl,
    text: createTextControl,
    color: createColorControl,
    file: createFileControl,
  };

  // Deep link: /?tool=<slug>#/edit opens that tool straight away.
  const initialTool = readToolFromUrl();
  if (!embed && isBatchInUrl()) openBatch(false);
  else if (initialTool) showTool(initialTool);
  if (embed) flashEmbedNote(); // sets the 'Open in Edit Studio' link for the tool in the URL

  return container;
}
