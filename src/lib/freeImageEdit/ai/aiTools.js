/**
 * Registry entries for the on-device AI tools. Imported by ../tools.js (so the
 * Edit Studio panel and runFreeEdit see them like every other free tool).
 * This file must stay light: no models, no DOM. 'ai' tools are run by runAiTool.js
 * (they need MediaPipe / the background model); 'restore-old-photo' is a pure
 * pixel tool and runs in the engine worker.
 */
import { restorePhoto } from './restoreMath.js';
import { BACKGROUND_MODES } from './backgroundMath.js';

const range = (key, label, min, max, def = 0, extra = {}) => ({ type: 'range', key, label, min, max, step: 1, default: def, ...extra });
const select = (key, label, options, def = options[0], extra = {}) => ({ type: 'select', key, label, options, default: def, ...extra });
const toggle = (key, label, def = false, extra = {}) => ({ type: 'toggle', key, label, default: def, ...extra });
const color = (key, label, def, extra = {}) => ({ type: 'color', key, label, default: def, ...extra });
const when = (key, ...values) => ({ showWhen: { key, in: values } });
const ico = (body) => `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`;

export const SELECT_OUTPUTS = ['Cut-out (transparent PNG)', 'Cut-out cropped to the object', 'Preview with outline'];
export const CAST_METHODS = ['Off', 'Gray-world', 'White patch', 'Auto'];

export const AI_TOOLS = [
  {
    slug: 'portrait-retouch', name: 'Portrait Retouch', group: 'AI Studio', kind: 'ai',
    description: 'Smooth skin, fix blemishes, brighten eyes, whiten teeth, add makeup',
    howTo: 'Upload a portrait (one or several faces) and move the sliders. A face-landmark model finds the skin, eyes, lips and teeth so each fix only touches its own area. Free: runs on your device, the photo is never uploaded.',
    icon: ico('<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4.4 3.6-8 8-8s8 3.6 8 8"/><path d="M9.5 8.2h.01M14.5 8.2h.01"/>'),
    controls: [
      range('smoothing', 'Skin smoothing', 0, 100, 45, { unit: '%' }),
      range('textureKeep', 'Keep skin texture', 0, 100, 35, { unit: '%', showWhen: { key: 'smoothing', notIn: [0] } }),
      range('blemish', 'Blemish reduction', 0, 100, 50, { unit: '%' }),
      range('eyes', 'Eye brighten', 0, 100, 25, { unit: '%' }),
      range('teeth', 'Teeth whitening', 0, 100, 30, { unit: '%' }),
      range('redEye', 'Red-eye fix', 0, 100, 40, { unit: '%' }),
      range('lighting', 'Face lighting', 0, 100, 15, { unit: '%' }),
      toggle('makeup', 'Add makeup', false),
      range('lipAmount', 'Lip colour amount', 0, 100, 40, { unit: '%', ...when('makeup', true) }),
      color('lipColor', 'Lip colour', '#c2185b', when('makeup', true)),
      range('blushAmount', 'Blush amount', 0, 100, 30, { unit: '%', ...when('makeup', true) }),
      color('blushColor', 'Blush colour', '#e57373', when('makeup', true)),
      toggle('onlyLargest', 'Only retouch the biggest face', false),
    ],
  },
  {
    slug: 'select-object', name: 'Cut Out Object', group: 'AI Studio', kind: 'ai',
    description: 'Click an object and cut it out as a transparent PNG',
    howTo: 'Upload a photo and give the point to click (percent from the left and from the top). An on-device selection model finds the whole object under that point. Free: runs on your device.',
    icon: ico('<path d="M4 4l7 17 2.5-7.5L21 11z"/>'),
    controls: [
      { type: 'number', key: 'x', label: 'Click: percent from the left', min: 0, max: 100, step: 0.5, default: 50 },
      { type: 'number', key: 'y', label: 'Click: percent from the top', min: 0, max: 100, step: 0.5, default: 50 },
      select('output', 'Result', SELECT_OUTPUTS),
      range('feather', 'Soften the edge', 0, 20, 1, { unit: 'px', px: true }),
      range('grow', 'Grow / shrink the selection', -10, 10, 0, { unit: 'px', px: true }),
    ],
  },
  {
    slug: 'background-studio', name: 'Background Studio', group: 'AI Studio', kind: 'ai',
    description: 'Replace the background: transparent, colour, gradient, blur or your own picture',
    howTo: 'Upload a photo, pick a new background and refine the edge. The subject is cut out on-device. For "Your image", upload the background picture too. Free: runs on your device.',
    secondary: { label: 'Background picture', showWhen: { key: 'mode', in: ['Your image'] } },
    icon: ico('<rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="9" cy="9" r="2"/><path d="M21 15l-5-5L5 21"/>'),
    controls: [
      select('mode', 'New background', BACKGROUND_MODES, 'Solid colour'),
      color('color', 'Colour', '#ffffff', when('mode', 'Solid colour', 'Gradient')),
      color('color2', 'Second colour', '#6d28d9', when('mode', 'Gradient')),
      range('angle', 'Gradient direction', 0, 360, 135, { unit: '°', ...when('mode', 'Gradient') }),
      range('blurAmount', 'Blur amount', 0, 100, 50, { unit: '%', ...when('mode', 'Blurred original') }),
      range('feather', 'Soften the edge', 0, 20, 2, { unit: 'px', px: true }),
      range('edgeShift', 'Edge shift (shrink / grow)', -10, 10, 0, { unit: 'px', px: true }),
      range('defringe', 'Remove old-background fringe', 0, 100, 70, { unit: '%' }),
      toggle('keepLighting', 'Keep original lighting', true, when('mode', 'Solid colour', 'Gradient', 'Blurred original', 'Your image')),
    ],
  },
  {
    slug: 'restore-old-photo', name: 'Restore Old Photo', group: 'Restore', kind: 'pixels',
    description: 'Low-light boost, dust and scratch removal, colour-cast fix (classic algorithms, not AI)',
    howTo: 'Upload a dark, noisy, faded or scratched photo. These are classic image-processing steps, not AI: they clean and balance the picture but cannot invent missing detail. Free: runs on your device.',
    icon: ico('<path d="M3 12a9 9 0 1 0 3-6.7"/><polyline points="3 4 3 10 9 10"/><path d="M12 8v4l3 2"/>'),
    controls: [
      range('lowLight', 'Low-light boost', 0, 100, 0, { unit: '%' }),
      range('lumaNoise', 'Grain / noise reduction', 0, 100, 25, { unit: '%' }),
      range('colorNoise', 'Colour speckle removal', 0, 100, 40, { unit: '%' }),
      range('scratches', 'Dust & scratch removal', 0, 100, 40, { unit: '%' }),
      select('castMethod', 'Colour cast fix', CAST_METHODS, 'Auto'),
      range('castAmount', 'Cast correction strength', 0, 100, 80, { unit: '%', showWhen: { key: 'castMethod', notIn: ['Off'] } }),
      range('fade', 'Restore faded contrast', 0, 100, 0, { unit: '%' }),
    ],
    run: (img, v) => restorePhoto(img, v),
  },
];
