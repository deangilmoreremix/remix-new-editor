import { describe, it, expect } from 'vitest';
import { FREE_ENGINE_TOOLS, FREE_ENGINE_SLUGS, getFreeEngineTool, defaultValues, runPixelTool, CUSTOM_LUT } from '../tools.js';
import { FREE_EDIT_TOOLS, isFreeEditTool } from '../index.js';
import { createImage } from '../pixels.js';

const TYPES = ['range', 'select', 'number', 'toggle', 'text', 'color', 'file'];
/** A small picture with detail, a gradient and some colour. */
function photo(w = 48, h = 32) {
  const img = createImage(w, h, [0, 0, 0, 255]);
  for (let y = 0; y < h; y += 1) for (let x = 0; x < w; x += 1) { const i = (y * w + x) * 4; img.data[i] = (x * 255) / w; img.data[i + 1] = (y * 255) / h; img.data[i + 2] = ((x + y) % 9) * 28; }
  return img;
}
const differs = (a, b) => a.width !== b.width || a.height !== b.height || a.data.some((v, i) => v !== b.data[i]);

describe('registry shape', () => {
  it('slugs are unique, every tool is described, and the studio knows them all', () => {
    expect(new Set(FREE_ENGINE_SLUGS).size).toBe(FREE_ENGINE_TOOLS.length);
    for (const t of FREE_ENGINE_TOOLS) {
      expect(t.name, t.slug).toBeTruthy(); expect(t.description, t.slug).toBeTruthy(); expect(t.howTo, t.slug).toMatch(/Free/); expect(t.icon, t.slug).toContain('<svg');
      expect(['pixels', 'canvas', 'export', 'ai'], t.slug).toContain(t.kind); expect(t.group, t.slug).toBeTruthy();
      expect(isFreeEditTool(t.slug), t.slug).toBe(true);
    }
    expect(FREE_EDIT_TOOLS).toEqual(expect.arrayContaining(['remove-background', 'upscale', 'reframe', 'add-watermark', ...FREE_ENGINE_SLUGS]));
    expect(getFreeEngineTool('nope')).toBeNull();
  });

  it('controls: valid types, unique keys, defaults inside their limits, selects contain their default, showWhen points at a real control', () => {
    for (const t of FREE_ENGINE_TOOLS) {
      const keys = t.controls.map((c) => c.key); expect(new Set(keys).size, t.slug).toBe(keys.length);
      for (const c of t.controls) {
        expect(TYPES, `${t.slug}.${c.key}`).toContain(c.type); expect(c.label, `${t.slug}.${c.key}`).toBeTruthy();
        if (c.type === 'range' || c.type === 'number') { expect(c.min).toBeLessThan(c.max); expect(c.default, `${t.slug}.${c.key}`).toBeGreaterThanOrEqual(c.min); expect(c.default, `${t.slug}.${c.key}`).toBeLessThanOrEqual(c.max); }
        if (c.type === 'select') { expect(c.options.length).toBeGreaterThan(1); expect(c.options, `${t.slug}.${c.key}`).toContain(c.default); }
        if (c.showWhen) { expect(keys, `${t.slug}.${c.key} showWhen`).toContain(c.showWhen.key); expect(c.showWhen.in || c.showWhen.notIn).toBeTruthy(); }
      }
    }
  });
});

describe('every pixel tool runs with its defaults and with every option', () => {
  const src = photo();
  const pixelTools = FREE_ENGINE_TOOLS.filter((t) => t.kind === 'pixels');
  it('there are pixel tools to test', () => expect(pixelTools.length).toBeGreaterThanOrEqual(12));

  for (const t of pixelTools) {
    it(`${t.slug}: defaults give a valid picture and never touch the input`, () => {
      const before = Array.from(src.data);
      const out = runPixelTool(t.slug, src, {});
      expect(out.width).toBeGreaterThan(0); expect(out.height).toBeGreaterThan(0); expect(out.data.length).toBe(out.width * out.height * 4);
      expect(Array.from(src.data)).toEqual(before);
    });
    for (const c of t.controls.filter((x) => x.type === 'select')) {
      it(`${t.slug}: every "${c.label}" option works`, () => {
        for (const option of c.options.filter((o) => o !== CUSTOM_LUT)) { // the custom-LUT option needs a file: covered in lut.test.js
          const out = runPixelTool(t.slug, src, { [c.key]: option });
          expect(out.data.length, `${t.slug} ${option}`).toBe(out.width * out.height * 4);
          expect(out.data.every((v) => Number.isFinite(v)), `${t.slug} ${option}`).toBe(true);
        }
      });
    }
    for (const c of t.controls.filter((x) => x.type === 'range' || x.type === 'number')) {
      it(`${t.slug}: "${c.label}" works at its minimum and maximum`, () => {
        for (const value of [c.min, c.max]) { const out = runPixelTool(t.slug, src, { [c.key]: value }); expect(out.data.length).toBe(out.width * out.height * 4); expect(out.data.every((v) => Number.isFinite(v))).toBe(true); }
      });
    }
  }
});

describe('what the tools actually do', () => {
  const src = photo();
  const run = (slug, values) => runPixelTool(slug, src, values);
  it('defaults that should be no-ops are no-ops', () => {
    for (const slug of ['adjust-colors', 'levels-curves', 'skew-perspective']) expect(differs(run(slug, {}), src), slug).toBe(false);
    expect(run('crop-rotate', {})).toMatchObject({ width: 48, height: 32 });
  });
  it('crop & rotate: ratio, rotate 90, flip', () => {
    expect(run('crop-rotate', { aspect: '1:1' })).toMatchObject({ width: 32, height: 32 });
    expect(run('crop-rotate', { rotate: 90 })).toMatchObject({ width: 32, height: 48 });
    expect(differs(run('crop-rotate', { flipH: true }), src)).toBe(true);
    const tilted = run('crop-rotate', { rotate: 5, trim: true }); expect(tilted.width).toBeLessThan(48);
    expect(run('crop-rotate', { rotate: 5, trim: false }).width).toBeGreaterThan(48);
  });
  it('resize: percent, longest side, exact, never enlarge', () => {
    expect(run('resize', { mode: 'Percent of original', percent: 50 })).toMatchObject({ width: 24, height: 16 });
    expect(run('resize', { mode: 'Longest side in pixels', edge: 24 })).toMatchObject({ width: 24, height: 16 });
    expect(run('resize', { mode: 'Exact size', width: 12, height: 0 })).toMatchObject({ width: 12, height: 8 });
    expect(run('resize', { mode: 'Percent of original', percent: 300, noUpscale: true })).toMatchObject({ width: 48, height: 32 });
  });
  it('filters: grayscale is grey, duotone uses its colours, posterize limits tones', () => {
    const g = run('photo-filters', { look: 'Grayscale' }); expect(g.data[0]).toBe(g.data[1]); expect(g.data[1]).toBe(g.data[2]);
    const d = run('photo-filters', { look: 'Duotone', dark: '#000000', light: '#00ff00' }); expect(d.data[0]).toBe(0); expect(d.data[2]).toBe(0);
    const p = run('photo-filters', { look: 'Posterize', levels: 3 }); expect(new Set(Array.from(p.data).filter((v, i) => i % 4 === 0)).size).toBeLessThanOrEqual(3);
    expect(run('photo-filters', { look: 'Grayscale', amount: 0 }).data).toEqual(src.data);
  });
  it('adjust: exposure brightens; replace colour moves a hue; restore reduces noise', () => {
    expect(run('adjust-colors', { exposure: 50 }).data[0]).toBeGreaterThanOrEqual(src.data[0]);
    expect(differs(run('selective-color', { fromHue: 0, toHue: 200, tolerance: 60, softness: 30 }), src)).toBe(true);
    expect(differs(run('restore-enhance', {}), src)).toBe(true);
    expect(run('levels-curves', { red: 60 }).data[0]).toBeGreaterThanOrEqual(src.data[0]);
    expect(differs(run('color-grading', {}), src)).toBe(true);
  });
  it('blur & sharpen and effects change the picture', () => {
    for (const type of ['Gaussian blur', 'Motion blur', 'Lens blur', 'Tilt-shift', 'Sharpen', 'Emboss', 'Edge detect']) expect(differs(run('blur-sharpen', { type, amount: 60 }), src), type).toBe(true);
    for (const effect of ['Vignette', 'Film grain', 'Glow', 'Bloom', 'Halftone', 'Pixelate', 'Glitch', 'Chromatic aberration', 'Oil painting', 'Watercolor']) expect(differs(run('photo-effects-free', { effect, amount: 70, size: 12 }), src), effect).toBe(true);
  });
  it('distortions change the picture; reflection adds height; mirror keeps the size', () => {
    for (const type of ['Swirl', 'Bulge', 'Pinch', 'Wave', 'Lens barrel', 'Lens correction', 'Heat haze', 'Mirror left', 'Mirror four ways']) expect(differs(run('distort-warp', { type, amount: 70 }), src), type).toBe(true);
    expect(run('distort-warp', { type: 'Reflection' }).height).toBeGreaterThan(32);
  });
  it('frames: corners go transparent, borders and shadows grow the canvas', () => {
    expect(run('frames-corners', { radius: 30 }).data[3]).toBe(0);
    expect(run('frames-corners', { frame: 'Solid border', borderWidth: 6 })).toMatchObject({ width: 60, height: 44 });
    expect(run('frames-corners', { frame: 'Polaroid', borderWidth: 6 }).height).toBeGreaterThan(44);
    const s = run('frames-corners', { shadow: true, transparentBg: true }); expect(s.width).toBeGreaterThan(48);
  });
  it('a non-pixel tool is refused by runPixelTool', () => {
    expect(() => runPixelTool('add-text', src, {})).toThrow(/not an on-device pixel tool/);
    expect(() => runPixelTool('nope', src, {})).toThrow();
    expect(defaultValues(getFreeEngineTool('resize')).percent).toBe(50);
  });
});

describe('on-device AI tools in the registry', () => {
  const AI = ['portrait-retouch', 'select-object', 'background-studio', 'restore-old-photo'];
  it('are registered, free, and runFreeEdit knows them (plus the replace-background alias)', () => {
    for (const slug of AI) { expect(getFreeEngineTool(slug), slug).toBeTruthy(); expect(isFreeEditTool(slug), slug).toBe(true); }
    expect(isFreeEditTool('replace-background')).toBe(true);
    for (const slug of ['portrait-retouch', 'select-object', 'background-studio']) expect(getFreeEngineTool(slug).kind).toBe('ai');
    expect(getFreeEngineTool('restore-old-photo').kind).toBe('pixels');
  });
  it('select-object takes the click as two number controls in percent', () => {
    const t = getFreeEngineTool('select-object');
    expect(t.controls.filter((c) => c.type === 'number').map((c) => c.key)).toEqual(['x', 'y']);
    expect(defaultValues(t)).toMatchObject({ x: 50, y: 50 });
  });
  it('restore-old-photo changes a picture with its defaults', () => {
    const noisy = photo(); expect(differs(runPixelTool('restore-old-photo', noisy, {}), noisy)).toBe(true);
  });
});
