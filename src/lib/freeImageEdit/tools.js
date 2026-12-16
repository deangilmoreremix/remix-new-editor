/**
 * Free image editing — the tool registry.
 *
 * Each entry describes one tool the user sees (name, help text, controls) and
 * how it runs. Tools of kind 'pixels' are PURE functions of a picture and the
 * control values, so they can run in a Worker; kind 'canvas'/'export'/'ai' need
 * the browser (text rendering, encoders, on-device models) and are run by
 * index.js.
 *
 * Control types match Edit Studio's panel: range, select, number, toggle,
 * text, color, file (a chosen file's text is the value). `showWhen: { key, in: [...] }` shows a control only while
 * another control has one of those values.
 */
import * as P from './pixels.js';
import * as T from './transforms.js';
import { parseCube, applyLut } from './lut.js';
import { LOOK_NAMES, getBuiltinLut } from './looks.js';
import { AI_TOOLS } from './ai/aiTools.js';

const n = (v, d = 0) => { const x = Number(v); return Number.isFinite(x) ? x : d; };
const on = (v, d = false) => (v === undefined || v === null ? d : v === true || v === 'true');
const pick = (label, table, fallback) => (Object.prototype.hasOwnProperty.call(table, label) ? table[label] : fallback);
const range = (key, label, min, max, def = 0, extra = {}) => ({ type: 'range', key, label, min, max, step: 1, default: def, ...extra });
const select = (key, label, options, def = options[0], extra = {}) => ({ type: 'select', key, label, options, default: def, ...extra });
const toggle = (key, label, def = false, extra = {}) => ({ type: 'toggle', key, label, default: def, ...extra });
const color = (key, label, def, extra = {}) => ({ type: 'color', key, label, default: def, ...extra });
const when = (key, ...values) => ({ showWhen: { key, in: values } });

export const ASPECT_OPTIONS = ['Original', '1:1', '4:5', '3:4', '4:3', '3:2', '16:9', '9:16', '21:9'];
export const FONT_OPTIONS = ['Sans-serif', 'Serif', 'Monospace', 'Impact', 'Georgia', 'Courier'];
export const POSITION_OPTIONS = ['Top left', 'Top center', 'Top right', 'Middle left', 'Center', 'Middle right', 'Bottom left', 'Bottom center', 'Bottom right'];

const FILTER_LOOKS = ['Grayscale', 'Sepia', 'Vintage', 'Retro', 'Duotone', 'Invert', 'Posterize', 'Threshold'];
const BLUR_TYPES = ['Gaussian blur', 'Motion blur', 'Lens blur', 'Tilt-shift', 'Sharpen', 'Emboss', 'Edge detect'];
const EFFECTS = ['Vignette', 'Film grain', 'Glow', 'Bloom', 'Halftone', 'Pixelate', 'Glitch', 'Chromatic aberration', 'Oil painting', 'Watercolor'];
const DISTORTIONS = ['Swirl', 'Bulge', 'Pinch', 'Wave', 'Lens barrel', 'Lens correction', 'Heat haze', 'Mirror left', 'Mirror right', 'Mirror top', 'Mirror bottom', 'Mirror four ways', 'Reflection'];
const RESIZE_MODES = ['Percent of original', 'Longest side in pixels', 'Exact size'];
const FORMATS = ['JPEG', 'PNG', 'WebP', 'AVIF'];


export const CUSTOM_LUT = 'My own LUT (.cube file)';
let lastCube = { text: null, lut: null };
/** Parse a .cube file once and reuse it while the same text comes in (a batch runs it for every picture). */
function cachedCube(text) {
  if (lastCube.text !== text) lastCube = { text, lut: parseCube(text) };
  return lastCube.lut;
}

const ico = (body) => `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`;

export const FREE_ENGINE_TOOLS = [
  {
    slug: 'crop-rotate', name: 'Crop & Rotate', group: 'Basics', kind: 'pixels',
    description: 'Crop to a ratio, rotate, straighten and flip',
    howTo: 'Upload a photo, pick a shape to crop to, then rotate or flip it. Free: runs on your device.',
    icon: ico('<path d="M6 2v14a2 2 0 002 2h14"/><path d="M18 22V8a2 2 0 00-2-2H2"/>'),
    controls: [
      select('aspect', 'Crop shape', ASPECT_OPTIONS),
      range('zoom', 'Zoom in', 100, 400, 100, { unit: '%', ...{} }),
      range('focusX', 'Crop position: left to right', 0, 100, 50, { unit: '%' }),
      range('focusY', 'Crop position: top to bottom', 0, 100, 50, { unit: '%' }),
      range('rotate', 'Rotate / straighten', -180, 180, 0, { step: 0.5, unit: '°' }),
      toggle('trim', 'Trim the empty corners after a small tilt', true),
      toggle('flipH', 'Flip left ↔ right'),
      toggle('flipV', 'Flip top ↕ bottom'),
    ],
    run(img, v) {
      let o = img; const angle = n(v.rotate);
      if (angle) o = Math.abs(angle) < 45 && on(v.trim, true) ? T.straightenImage(o, angle) : T.rotateImage(o, angle);
      o = T.flipImage(o, { horizontal: on(v.flipH), vertical: on(v.flipV) });
      const c = T.planCrop(o.width, o.height, v.aspect || 'Original', { zoom: n(v.zoom, 100), focusX: n(v.focusX, 50), focusY: n(v.focusY, 50) });
      return T.cropImage(o, c);
    },
  },
  {
    slug: 'resize', name: 'Resize', group: 'Basics', kind: 'pixels',
    description: 'Make a picture smaller or larger',
    howTo: 'Upload a photo and choose a new size by percent, longest side or exact pixels. Free: runs on your device.',
    icon: ico('<polyline points="15 3 21 3 21 9"/><polyline points="9 21 3 21 3 15"/><line x1="21" y1="3" x2="14" y2="10"/><line x1="3" y1="21" x2="10" y2="14"/>'),
    controls: [
      select('mode', 'Resize by', RESIZE_MODES),
      range('percent', 'Size', 10, 400, 50, { unit: '%', ...when('mode', RESIZE_MODES[0]) }),
      { type: 'number', key: 'edge', label: 'Longest side (px)', px: true, min: 16, max: 16384, step: 1, default: 1080, ...when('mode', RESIZE_MODES[1]) },
      { type: 'number', key: 'width', label: 'Width (px)', px: true, min: 0, max: 16384, step: 1, default: 1080, ...when('mode', RESIZE_MODES[2]) },
      { type: 'number', key: 'height', label: 'Height (px, 0 = automatic)', px: true, min: 0, max: 16384, step: 1, default: 0, ...when('mode', RESIZE_MODES[2]) },
      toggle('keepAspect', 'Keep the proportions', true, when('mode', RESIZE_MODES[2])),
      toggle('noUpscale', 'Never enlarge', false),
    ],
    run(img, v) {
      const mode = pick(v.mode, { [RESIZE_MODES[0]]: 'percent', [RESIZE_MODES[1]]: 'edge', [RESIZE_MODES[2]]: 'exact' }, 'percent');
      const s = T.planResize(img.width, img.height, { mode, percent: n(v.percent, 100), edge: n(v.edge, 1080), width: n(v.width), height: n(v.height), keepAspect: on(v.keepAspect, true), noUpscale: on(v.noUpscale) });
      return T.resizeImage(img, s.width, s.height);
    },
  },
  {
    slug: 'skew-perspective', name: 'Skew & Perspective', group: 'Basics', kind: 'pixels',
    description: 'Skew, and fix leaning buildings and tilted shots',
    howTo: 'Upload a photo, then use the keystone sliders to straighten a building shot from below, or skew for effect. Free: runs on your device.',
    icon: ico('<path d="M4 8l4-4h12l-4 4z"/><path d="M4 8v12h12V8"/><path d="M16 8l4-4v12l-4 4"/>'),
    controls: [
      range('vertical', 'Perspective: top narrower / wider', -50, 50, 0, { unit: '%' }),
      range('horizontal', 'Perspective: left narrower / wider', -50, 50, 0, { unit: '%' }),
      range('skewX', 'Skew sideways', -45, 45, 0, { unit: '°' }),
      range('skewY', 'Skew up / down', -45, 45, 0, { unit: '°' }),
    ],
    run(img, v) {
      let o = T.keystoneImage(img, { vertical: n(v.vertical), horizontal: n(v.horizontal) });
      o = T.skewImage(o, { skewX: n(v.skewX), skewY: n(v.skewY) });
      return o;
    },
  },
  {
    slug: 'adjust-colors', name: 'Adjust Colors', group: 'Color', kind: 'pixels',
    description: 'Brightness, contrast, exposure, saturation, temperature and more',
    howTo: 'Upload a photo and move the sliders. Free: runs on your device.',
    icon: ico('<line x1="4" y1="21" x2="4" y2="14"/><line x1="4" y1="10" x2="4" y2="3"/><line x1="12" y1="21" x2="12" y2="12"/><line x1="12" y1="8" x2="12" y2="3"/><line x1="20" y1="21" x2="20" y2="16"/><line x1="20" y1="12" x2="20" y2="3"/><line x1="1" y1="14" x2="7" y2="14"/><line x1="9" y1="8" x2="15" y2="8"/><line x1="17" y1="16" x2="23" y2="16"/>'),
    controls: [
      range('exposure', 'Exposure', -100, 100), range('brightness', 'Brightness', -100, 100), range('contrast', 'Contrast', -100, 100),
      range('highlights', 'Highlights', -100, 100), range('shadows', 'Shadows', -100, 100),
      range('saturation', 'Saturation', -100, 100), range('vibrance', 'Vibrance', -100, 100),
      range('temperature', 'Temperature (cool ↔ warm)', -100, 100), range('tint', 'Tint (green ↔ magenta)', -100, 100),
      range('hue', 'Hue', -180, 180, 0, { unit: '°' }),
    ],
    run: (img, v) => P.adjustImage(img, Object.fromEntries(['exposure', 'brightness', 'contrast', 'highlights', 'shadows', 'saturation', 'vibrance', 'temperature', 'tint', 'hue'].map((k) => [k, n(v[k])]))),
  },
  {
    slug: 'levels-curves', name: 'Levels, Curves & Channels', group: 'Color', kind: 'pixels',
    description: 'Black and white points, gamma, tone curve and RGB channels',
    howTo: 'Upload a photo and shape its tones: set the black and white points, bend the curve, or boost a colour channel. Free: runs on your device.',
    icon: ico('<polyline points="3 20 9 12 14 15 21 4"/><line x1="3" y1="21" x2="21" y2="21"/>'),
    controls: [
      range('blackPoint', 'Black point', 0, 60, 0, { unit: '%' }), range('whitePoint', 'White point', 40, 100, 100, { unit: '%' }),
      range('gamma', 'Midtones (gamma)', 0.3, 3, 1, { step: 0.05 }),
      range('cShadows', 'Curve: shadows', 0, 50, 25), range('cMid', 'Curve: midtones', 20, 80, 50), range('cHigh', 'Curve: highlights', 50, 100, 75),
      range('red', 'Red channel', -100, 100), range('green', 'Green channel', -100, 100), range('blue', 'Blue channel', -100, 100),
    ],
    run(img, v) {
      let o = P.adjustImage(img, { blackPoint: n(v.blackPoint), whitePoint: n(v.whitePoint, 100), gamma: n(v.gamma, 1), red: n(v.red), green: n(v.green), blue: n(v.blue) });
      o = P.curvesImage(o, { shadows: n(v.cShadows, 25), midtones: n(v.cMid, 50), highlights: n(v.cHigh, 75) });
      return o;
    },
  },
  {
    slug: 'color-grading', name: 'Color Grading', group: 'Color', kind: 'pixels',
    description: 'Tint the shadows, midtones and highlights',
    howTo: 'Upload a photo and pick a colour for each tone range, like a film look. Free: runs on your device.',
    icon: ico('<circle cx="12" cy="12" r="9"/><path d="M12 3a9 9 0 000 18"/>'),
    controls: [
      color('shadows', 'Shadows', '#3a4a8a'), color('midtones', 'Midtones', '#808080'), color('highlights', 'Highlights', '#ffb36b'),
      range('amount', 'Strength', 0, 100, 60, { unit: '%' }),
    ],
    run(img, v) {
      const vec = (hex) => P.parseColor(hex, [128, 128, 128]).map((c) => ((c - 128) / 128) * 100 * (n(v.amount, 60) / 100) * 1.6);
      return P.colorBalance(img, { shadows: vec(v.shadows || '#3a4a8a'), midtones: vec(v.midtones || '#808080'), highlights: vec(v.highlights || '#ffb36b') });
    },
  },
  {
    slug: 'apply-lut', name: 'Apply LUT / Look', group: 'Color', kind: 'pixels',
    description: 'Film looks, or load your own .cube colour LUT',
    howTo: 'Upload a photo, pick a built-in look or load a .cube LUT file (1D or 3D), and set how strongly to apply it. Free: runs on your device.',
    icon: ico('<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M3 9h18M3 15h18M9 3v18M15 3v18"/>'),
    controls: [
      select('look', 'Look', [...LOOK_NAMES, CUSTOM_LUT], LOOK_NAMES[0]),
      { type: 'file', key: 'lutText', label: 'LUT file (.cube)', accept: '.cube,text/plain', ...when('look', CUSTOM_LUT) },
      range('amount', 'Strength', 0, 100, 100, { unit: '%' }),
    ],
    run(img, v) {
      let lut;
      if (v.look === CUSTOM_LUT) {
        if (!v.lutText) throw new Error('Choose a .cube LUT file first.');
        lut = cachedCube(String(v.lutText));
      } else lut = getBuiltinLut(LOOK_NAMES.includes(v.look) ? v.look : LOOK_NAMES[0]);
      return applyLut(img, lut, n(v.amount, 100));
    },
  },
  {
    slug: 'selective-color', name: 'Replace Color', group: 'Color', kind: 'pixels',
    description: 'Change one colour in a photo to another',
    howTo: 'Upload a photo, set the colour to change (as a hue 0–360) and what to turn it into. Free: runs on your device.',
    icon: ico('<path d="M12 2.7l5.7 5.7a8 8 0 11-11.4 0z"/>'),
    controls: [
      range('fromHue', 'Colour to change (hue)', 0, 360, 0, { unit: '°' }), range('toHue', 'Change it to (hue)', 0, 360, 120, { unit: '°' }),
      range('tolerance', 'How close a colour must be', 5, 90, 30, { unit: '°' }), range('softness', 'Soft edge', 0, 90, 20, { unit: '°' }),
      range('saturation', 'Saturation of the new colour', -100, 100, 0), range('lightness', 'Lightness of the new colour', -100, 100, 0),
    ],
    run: (img, v) => P.replaceColor(img, { fromHue: n(v.fromHue), toHue: n(v.toHue, 120), tolerance: n(v.tolerance, 30), softness: n(v.softness, 20), saturation: n(v.saturation), lightness: n(v.lightness) }),
  },
  {
    slug: 'restore-enhance', name: 'Restore & Enhance', group: 'Color', kind: 'pixels',
    description: 'Auto colour and contrast, noise reduction, sharpening',
    howTo: 'Upload a dull, noisy or soft photo and tick what to fix. Free: runs on your device.',
    icon: ico('<path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9z"/>'),
    controls: [
      toggle('auto', 'Auto colour and contrast', true), range('autoAmount', 'Auto strength', 0, 100, 100, { unit: '%' }),
      range('denoise', 'Reduce noise', 0, 100, 30), range('sharpen', 'Sharpen', 0, 200, 60), range('saturation', 'Colour boost', -50, 50, 8),
    ],
    run(img, v) {
      let o = img;
      if (on(v.auto, true)) o = P.mixImages(o, P.autoEnhance(o), n(v.autoAmount, 100));
      if (n(v.denoise) > 0) o = P.denoise(o, { strength: n(v.denoise), radius: 2 });
      if (n(v.saturation)) o = P.adjustImage(o, { saturation: n(v.saturation) });
      if (n(v.sharpen) > 0) o = P.sharpen(o, { amount: n(v.sharpen), radius: 1.2 });
      return o;
    },
  },
  {
    slug: 'photo-filters', name: 'Photo Filters', group: 'Looks & effects', kind: 'pixels',
    description: 'Black & white, sepia, vintage, retro, duotone and more',
    howTo: 'Upload a photo and choose a look. Free: runs on your device.',
    icon: ico('<circle cx="9" cy="9" r="5"/><circle cx="15" cy="9" r="5"/><circle cx="12" cy="15" r="5"/>'),
    controls: [
      select('look', 'Look', FILTER_LOOKS), range('amount', 'Strength', 0, 100, 100, { unit: '%' }),
      color('dark', 'Shadow colour', '#1b1464', when('look', 'Duotone')), color('light', 'Highlight colour', '#ffd36e', when('look', 'Duotone')),
      range('levels', 'Number of tones', 2, 12, 4, when('look', 'Posterize')), range('cut', 'Threshold', 5, 95, 50, { unit: '%', ...when('look', 'Threshold') }),
    ],
    run(img, v) {
      const a = n(v.amount, 100);
      switch (v.look) {
        case 'Sepia': return P.sepia(img, a);
        case 'Vintage': return P.vintage(img, a);
        case 'Retro': return P.retro(img, a);
        case 'Duotone': return P.duotone(img, { dark: v.dark || '#1b1464', light: v.light || '#ffd36e', amount: a });
        case 'Invert': return P.invert(img, a);
        case 'Posterize': return P.mixImages(img, P.posterize(img, n(v.levels, 4)), a);
        case 'Threshold': return P.mixImages(img, P.threshold(img, n(v.cut, 50)), a);
        default: return P.grayscale(img, a);
      }
    },
  },
  {
    slug: 'blur-sharpen', name: 'Blur & Sharpen', group: 'Looks & effects', kind: 'pixels',
    description: 'Gaussian, motion and lens blur, tilt-shift, sharpen, emboss, edges',
    howTo: 'Upload a photo, choose a type and set the amount. Free: runs on your device.',
    icon: ico('<circle cx="12" cy="12" r="3"/><circle cx="12" cy="12" r="7" stroke-dasharray="2 3"/>'),
    controls: [
      select('type', 'Type', BLUR_TYPES), range('amount', 'Amount', 1, 100, 30),
      range('angle', 'Direction', -90, 90, 0, { unit: '°', ...when('type', 'Motion blur') }),
      range('position', 'Sharp band position', 10, 90, 50, { unit: '%', ...when('type', 'Tilt-shift') }), range('band', 'Sharp band height', 5, 60, 25, { unit: '%', ...when('type', 'Tilt-shift') }),
    ],
    run(img, v) {
      const a = n(v.amount, 30); const base = Math.max(img.width, img.height) / 100; // amounts scale with picture size
      switch (v.type) {
        case 'Motion blur': return P.motionBlur(img, { length: Math.max(2, Math.round((a / 100) * base * 6)), angle: n(v.angle) });
        case 'Lens blur': return P.lensBlur(img, Math.max(1, Math.round((a / 100) * base * 1.2)));
        case 'Tilt-shift': return P.tiltShift(img, { blur: Math.max(2, Math.round((a / 100) * base * 1.6)), position: n(v.position, 50), band: n(v.band, 25) });
        case 'Sharpen': return P.sharpen(img, { amount: a * 2, radius: Math.max(0.8, base / 6) });
        case 'Emboss': return P.emboss(img, a * 2);
        case 'Edge detect': return P.edgeDetect(img);
        default: return P.gaussianBlur(img, Math.max(1, (a / 100) * base * 2.5));
      }
    },
  },
  {
    slug: 'photo-effects-free', name: 'Creative Effects', group: 'Looks & effects', kind: 'pixels',
    description: 'Vignette, film grain, glow, halftone, pixelate, glitch, oil paint',
    howTo: 'Upload a photo and pick an effect. Free: runs on your device.',
    icon: ico('<polygon points="12 2 15 9 22 9.5 17 14.5 18.5 22 12 18 5.5 22 7 14.5 2 9.5 9 9"/>'),
    controls: [
      select('effect', 'Effect', EFFECTS), range('amount', 'Amount', 0, 100, 50),
      range('size', 'Size', 1, 60, 8, { ...when('effect', 'Film grain', 'Glow', 'Bloom', 'Halftone', 'Pixelate', 'Chromatic aberration', 'Oil painting') }),
      range('angle', 'Angle', 0, 180, 45, { unit: '°', ...when('effect', 'Halftone', 'Chromatic aberration') }),
      toggle('colorDots', 'Coloured dots', false, when('effect', 'Halftone')),
      range('seed', 'Variation', 1, 99, 7, when('effect', 'Film grain', 'Glitch', 'Watercolor')),
    ],
    run(img, v) {
      const a = n(v.amount, 50); const s = n(v.size, 8); const base = Math.max(img.width, img.height) / 100;
      switch (v.effect) {
        case 'Film grain': return P.filmGrain(img, { amount: a, size: Math.max(1, Math.round(s / 4)), seed: n(v.seed, 7) });
        case 'Glow': return P.glow(img, { amount: a, radius: Math.max(2, s * base / 4), threshold: 55 });
        case 'Bloom': return P.glow(img, { amount: a, radius: Math.max(3, s * base / 4), threshold: 45, bloom: true });
        case 'Halftone': return P.halftone(img, { size: Math.max(3, s * base / 6), angle: n(v.angle, 45), color: on(v.colorDots) });
        case 'Pixelate': return P.pixelate(img, Math.max(2, Math.round((s / 60) * base * 8)));
        case 'Glitch': return P.glitch(img, { amount: a, seed: n(v.seed, 3) });
        case 'Chromatic aberration': return P.chromaticAberration(img, { amount: Math.max(1, (a / 100) * base * 1.2 + s / 10), angle: n(v.angle) });
        case 'Oil painting': return P.oilPaint(img, { radius: Math.max(1, Math.round(s / 3)), levels: 12 + Math.round(a / 6) });
        case 'Watercolor': return P.watercolor(img, { detail: 100 - a, seed: n(v.seed, 5) });
        default: return P.vignette(img, { amount: a * 1.2, size: 35, feather: 65 });
      }
    },
  },
  {
    slug: 'distort-warp', name: 'Distort & Warp', group: 'Looks & effects', kind: 'pixels',
    description: 'Swirl, bulge, pinch, wave, lens correction, mirror, reflection',
    howTo: 'Upload a photo, choose a distortion and set the amount. Free: runs on your device.',
    icon: ico('<path d="M2 12c2-4 4-4 6 0s4 4 6 0 4-4 8 0"/>'),
    controls: [
      select('type', 'Distortion', DISTORTIONS), range('amount', 'Amount', 1, 100, 50),
      range('centerX', 'Centre: left to right', 0, 100, 50, { unit: '%', ...when('type', 'Swirl', 'Bulge', 'Pinch') }),
      range('centerY', 'Centre: top to bottom', 0, 100, 50, { unit: '%', ...when('type', 'Swirl', 'Bulge', 'Pinch') }),
    ],
    run(img, v) {
      const a = n(v.amount, 50); const cx = n(v.centerX, 50); const cy = n(v.centerY, 50); const base = Math.max(img.width, img.height) / 100;
      switch (v.type) {
        case 'Bulge': return P.bulge(img, { strength: a, radius: 55, centerX: cx, centerY: cy });
        case 'Pinch': return P.bulge(img, { strength: -a * 0.9, radius: 55, centerX: cx, centerY: cy });
        case 'Wave': return P.wave(img, { amplitude: (a / 100) * base * 1.6, wavelength: Math.max(8, base * 9) });
        case 'Lens barrel': return P.lensDistortion(img, { amount: a * 0.6 });
        case 'Lens correction': return P.lensDistortion(img, { amount: -a * 0.6 });
        case 'Heat haze': return P.displace(img, { amount: (a / 100) * base * 0.9, scale: Math.max(12, base * 5) });
        case 'Mirror left': return P.mirror(img, 'left');
        case 'Mirror right': return P.mirror(img, 'right');
        case 'Mirror top': return P.mirror(img, 'top');
        case 'Mirror bottom': return P.mirror(img, 'bottom');
        case 'Mirror four ways': return P.mirror(img, 'quad');
        case 'Reflection': return P.reflection(img, { height: 40, opacity: a, gap: 0 });
        default: return P.swirl(img, { angle: a * 3.6, radius: 60, centerX: cx, centerY: cy });
      }
    },
  },
  {
    slug: 'frames-corners', name: 'Frames, Corners & Shadow', group: 'Finishing', kind: 'pixels',
    description: 'Rounded corners, borders, photo frames and a drop shadow',
    howTo: 'Upload a photo, round its corners, add a border or frame and a soft shadow. Free: runs on your device.',
    icon: ico('<rect x="3" y="3" width="18" height="18" rx="5"/>'),
    controls: [
      range('radius', 'Round the corners', 0, 50, 0, { unit: '%' }),
      select('frame', 'Frame', ['None', 'Solid border', 'Double border', 'Polaroid']), range('borderWidth', 'Border width', 1, 120, 24, { unit: 'px', px: true, ...when('frame', 'Solid border', 'Double border', 'Polaroid') }),
      color('borderColor', 'Border colour', '#ffffff', when('frame', 'Solid border', 'Double border', 'Polaroid')), color('lineColor', 'Inner line colour', '#222222', when('frame', 'Double border')),
      toggle('shadow', 'Drop shadow', false), range('shadowBlur', 'Shadow softness', 0, 80, 20, { px: true, ...when('shadow', true) }), range('shadowOpacity', 'Shadow strength', 5, 100, 50, { unit: '%', ...when('shadow', true) }),
      color('background', 'Background behind the shadow (leave white for a flat page)', '#ffffff', when('shadow', true)), toggle('transparentBg', 'Transparent background', false, when('shadow', true)),
    ],
    run(img, v) {
      let o = img;
      if (n(v.radius) > 0) o = T.roundCorners(o, n(v.radius));
      const frame = pick(v.frame, { 'Solid border': 'solid', 'Double border': 'double', Polaroid: 'polaroid' }, null);
      if (frame) o = T.addBorder(o, { width: n(v.borderWidth, 24), color: v.borderColor || '#ffffff', innerColor: v.lineColor || '#222222', style: frame });
      if (on(v.shadow)) o = T.dropShadow(o, { blur: n(v.shadowBlur, 20), offsetX: 6, offsetY: 10, opacity: n(v.shadowOpacity, 50), background: on(v.transparentBg) ? null : (v.background || '#ffffff') });
      return o;
    },
  },
  {
    slug: 'add-text', name: 'Add Text', group: 'Finishing', kind: 'canvas',
    description: 'Put text on a photo: any font, colour, position, outline, curve',
    howTo: 'Upload a photo, type your text and choose where it goes. Free: runs on your device.',
    icon: ico('<polyline points="4 7 4 4 20 4 20 7"/><line x1="9" y1="20" x2="15" y2="20"/><line x1="12" y1="4" x2="12" y2="20"/>'),
    controls: [
      { type: 'text', key: 'text', label: 'Text', placeholder: 'Your text', default: 'Your text' },
      select('font', 'Font', FONT_OPTIONS), range('size', 'Size', 2, 40, 10, { unit: '% of height' }),
      color('color', 'Colour', '#ffffff'), range('opacity', 'Opacity', 5, 100, 100, { unit: '%' }),
      select('position', 'Position', POSITION_OPTIONS, 'Bottom center'),
      toggle('bold', 'Bold', true), toggle('italic', 'Italic', false),
      range('outline', 'Outline width', 0, 20, 0), color('outlineColor', 'Outline colour', '#000000', { showWhen: { key: 'outline', notIn: [0] } }),
      toggle('shadow', 'Shadow', true), range('curve', 'Curve the text', -100, 100, 0),
    ],
  },
  {
    slug: 'compress-convert', name: 'Compress & Convert', group: 'Export', kind: 'export',
    description: 'Make files smaller or change format: JPEG, PNG, WebP, AVIF',
    howTo: 'Upload a photo, choose a format and quality, and download a lighter file. Free: runs on your device.',
    icon: ico('<polyline points="8 17 12 21 16 17"/><line x1="12" y1="12" x2="12" y2="21"/><path d="M20.9 18.6A5 5 0 0018 9h-1.3A8 8 0 103 16.3"/>'),
    controls: [
      select('format', 'Format', FORMATS), range('quality', 'Quality', 1, 100, 82, { unit: '%', ...when('format', 'JPEG', 'WebP', 'AVIF') }),
      { type: 'number', key: 'maxEdge', label: 'Longest side (px, 0 = keep size)', min: 0, max: 16384, step: 1, default: 0 },
      { type: 'number', key: 'targetKB', label: 'Aim for at most (KB, 0 = off)', min: 0, max: 20000, step: 10, default: 0, ...when('format', 'JPEG', 'WebP', 'AVIF') },
      { type: 'select', key: 'background', label: 'Fill see-through areas with', options: ['White', 'Black'], default: 'White', ...when('format', 'JPEG') },
    ],
  },
  {
    slug: 'vectorize', name: 'Vectorize to SVG', group: 'Export', kind: 'export',
    description: 'Turn a picture into an editable SVG with paths',
    howTo: 'Upload a logo, drawing or simple photo and get a scalable SVG. Free: runs on your device.',
    icon: ico('<path d="M3 17l6-6 4 4 8-8"/><circle cx="3" cy="17" r="1.5"/><circle cx="9" cy="11" r="1.5"/><circle cx="13" cy="15" r="1.5"/><circle cx="21" cy="7" r="1.5"/>'),
    controls: [
      range('colors', 'Number of colours', 2, 32, 8), range('detail', 'Detail', 1, 10, 5), range('smooth', 'Smoothing', 0, 10, 1),
      { type: 'number', key: 'maxEdge', label: 'Work at most this big (px)', min: 64, max: 2048, step: 16, default: 640 },
    ],
  },
  {
    slug: 'remove-metadata', name: 'Remove Metadata', group: 'Export', kind: 'export',
    description: 'Strip GPS location, camera and date info from a photo',
    howTo: 'Upload a photo and download a clean copy with no EXIF: no GPS location, camera model, date or software. The picture itself is not resized. Free: runs on your device.',
    icon: ico('<path d="M12 2l8 4v6c0 5-3.5 8.5-8 10-4.5-1.5-8-5-8-10V6z"/><line x1="9" y1="9" x2="15" y2="15"/><line x1="15" y1="9" x2="9" y2="15"/>'),
    controls: [
      select('format', 'Save as', ['Same as original', 'JPEG', 'PNG', 'WebP']),
      range('quality', 'Quality', 1, 100, 92, { unit: '%', ...when('format', 'Same as original', 'JPEG', 'WebP') }),
    ],
  },
];
// On-device AI tools (portrait retouch, cut out object, background studio) and old-photo restore: see ./ai/aiTools.js
FREE_ENGINE_TOOLS.push(...AI_TOOLS);

export const FREE_ENGINE_SLUGS = Object.freeze(FREE_ENGINE_TOOLS.map((t) => t.slug));
export const getFreeEngineTool = (slug) => FREE_ENGINE_TOOLS.find((t) => t.slug === slug) || null;

/** Default value for every control of a tool, keyed by control key. */
export function defaultValues(tool) {
  return Object.fromEntries((tool.controls || []).map((c) => [c.key, c.default]));
}

/** Run a 'pixels' tool on a picture. Pure: safe in a Worker and in tests. */
export function runPixelTool(slug, img, values = {}) {
  const tool = getFreeEngineTool(slug);
  if (!tool || tool.kind !== 'pixels') throw new Error(`"${slug}" is not an on-device pixel tool.`);
  return tool.run(img, { ...defaultValues(tool), ...values });
}
