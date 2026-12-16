import { describe, it, expect } from 'vitest';
import * as M from '../model.js';
import { createHistory } from '../history.js';
import { computeCells, COLLAGE_TEMPLATES } from '../collage.js';
import { serializeProject, parseProject, ProjectError } from '../project.js';
import { isControlVisible, defaultsOf } from '../controls.js';
import { effectsKey, EFFECT_TOOLS, effectDefaults } from '../effectsRunner.js';
import { BLEND_MODES, blendToOp, normalizeStops, sampleStops, linearGradientLine } from '../blend.js';
import { resizeBox, resizeLayer, hitLayer, pickLayer, rotationFromPoint, canvasToRasterPx, coverCrop, fitRectToAspect, snapToCanvasCenter, anchorPosition, toLocal, fromLocal } from '../geometry.js';
import { layoutText } from '../textLayout.js';
import { invertMaskData, applyMaskData, rasterSizeFor } from '../masks.js';
import { dabPoints } from '../brush.js';

const img = (id, extra = {}) => M.createImageLayer({ id, name: id, assetId: `a_${id}`, nat: { w: 400, h: 300 }, x: 500, y: 500, w: 400, h: 300, ...extra });
const withLayers = (...ids) => ids.reduce((s, id) => M.addLayer(s, img(id)), M.createState(1000, 1000));

describe('layer reducers', () => {
  it('adds, selects, removes and reorders layers', () => {
    let s = withLayers('a', 'b', 'c');
    expect(s.layers.map((l) => l.id)).toEqual(['a', 'b', 'c']);
    expect(s.selectedId).toBe('c');
    s = M.moveLayer(s, 'a', 1);
    expect(s.layers.map((l) => l.id)).toEqual(['b', 'a', 'c']);
    s = M.reorderLayer(s, 'c', 0);
    expect(s.layers.map((l) => l.id)).toEqual(['c', 'b', 'a']);
    s = M.moveLayer(s, 'c', -5);
    expect(s.layers[0].id).toBe('c');
    s = M.removeLayer(s, 'c');
    expect(s.layers.map((l) => l.id)).toEqual(['b', 'a']);
    expect(s.selectedId).toBeTruthy();
  });
  it('is immutable', () => {
    const s = withLayers('a');
    const frozen = JSON.stringify(s);
    M.updateLayer(s, 'a', { opacity: 0.3 });
    M.moveLayer(s, 'a', 1);
    expect(JSON.stringify(s)).toBe(frozen);
  });
  it('duplicates with a new id, same asset and fresh effect ids', () => {
    let s = withLayers('a');
    s = M.addEffect(s, 'a', 'adjust-colors', { brightness: 10 });
    s = M.duplicateLayer(s, 'a', 'dup');
    expect(s.layers).toHaveLength(2);
    const [orig, dup] = s.layers;
    expect(dup.id).toBe('dup');
    expect(dup.assetId).toBe(orig.assetId);
    expect(dup.effects[0].id).not.toBe(orig.effects[0].id);
    expect(dup.name).toMatch(/copy/);
    expect(s.selectedId).toBe('dup');
  });
  it('merges the top layer into the one below', () => {
    const s = withLayers('a', 'b', 'c');
    const merged = M.createImageLayer({ id: 'm', assetId: 'a_m', nat: { w: 10, h: 10 } });
    const out = M.mergeDown(s, 'c', merged);
    expect(out.layers.map((l) => l.id)).toEqual(['a', 'm']);
    expect(out.selectedId).toBe('m');
    expect(M.mergeDown(s, 'a', merged)).toBe(s);
  });
  it('finds the clipping base', () => {
    const s = withLayers('a', 'b', 'c');
    const layers = s.layers.map((l) => (l.id === 'c' || l.id === 'b' ? { ...l, clip: true } : l));
    expect(M.clipBaseOf(layers, 2).id).toBe('a');
    expect(M.clipBaseOf(layers, 0)).toBeNull();
  });
  it('manages the effect stack (add / update / move / remove)', () => {
    let s = withLayers('a');
    s = M.addEffect(s, 'a', 'adjust-colors', {}, 'f1');
    s = M.addEffect(s, 'a', 'blur-sharpen', {}, 'f2');
    s = M.addEffect(s, 'a', 'photo-filters', {}, 'f3');
    s = M.moveEffect(s, 'a', 'f3', -2);
    expect(s.layers[0].effects.map((e) => e.id)).toEqual(['f3', 'f1', 'f2']);
    s = M.updateEffect(s, 'a', 'f1', { values: { brightness: 20 } });
    expect(s.layers[0].effects[1].values.brightness).toBe(20);
    s = M.removeEffect(s, 'a', 'f1');
    expect(s.layers[0].effects.map((e) => e.id)).toEqual(['f3', 'f2']);
    expect(M.moveEffect(s, 'a', 'f3', -1)).toBe(s);
  });
  it('reports referenced assets (photos and masks)', () => {
    let s = withLayers('a', 'b');
    s = M.updateLayer(s, 'a', { mask: { assetId: 'mask1', invert: false, enabled: true } });
    expect([...M.referencedAssets(s)].sort()).toEqual(['a_a', 'a_b', 'mask1']);
  });
});

describe('canvas operations', () => {
  it('crops: shifts layers and sets the new size', () => {
    const s = M.cropCanvas(withLayers('a'), { x: 100, y: 50, w: 600, h: 400 });
    expect(s.canvas.width).toBe(600); expect(s.canvas.height).toBe(400);
    expect(s.layers[0].x).toBe(400); expect(s.layers[0].y).toBe(450);
  });
  it('resizes centred and scaled', () => {
    const c = M.resizeCanvas(withLayers('a'), 2000, 1000, 'center');
    expect(c.layers[0].x).toBe(1000); expect(c.layers[0].w).toBe(400);
    const sc = M.resizeCanvas(withLayers('a'), 500, 500, 'scale');
    expect(sc.layers[0].w).toBe(200); expect(sc.layers[0].x).toBe(250);
  });
  it('rotating 4 times returns to the start; flip twice too', () => {
    const s0 = M.updateLayer(withLayers('a'), 'a', { x: 300, y: 700, rotation: 20 });
    let s = s0;
    for (let i = 0; i < 4; i += 1) s = M.rotateCanvas90(s, 1);
    expect(s.canvas).toEqual(s0.canvas);
    expect(s.layers[0].x).toBeCloseTo(300); expect(s.layers[0].y).toBeCloseTo(700); expect(s.layers[0].rotation).toBeCloseTo(20);
    const r = M.rotateCanvas90(M.setCanvas(s0, { width: 800, height: 600 }), 1);
    expect(r.canvas.width).toBe(600); expect(r.canvas.height).toBe(800);
    const f = M.flipCanvas(M.flipCanvas(s0, 'h'), 'h');
    expect(f.layers[0].x).toBe(300); expect(f.layers[0].flipX).toBe(false);
  });
  it('clamps canvas size', () => {
    expect(M.setCanvas(M.createState(), { width: 99999, height: 1 }).canvas).toMatchObject({ width: M.MAX_CANVAS, height: M.MIN_CANVAS });
  });
});

describe('history', () => {
  it('undo/redo and bounded depth of at least 50 steps', () => {
    const h = createHistory(0, { limit: 100 });
    for (let i = 1; i <= 80; i += 1) h.commit(i);
    expect(h.pastLength).toBe(80);
    for (let i = 0; i < 60; i += 1) h.undo();
    expect(h.present).toBe(20);
    h.redo();
    expect(h.present).toBe(21);
    h.commit(999);
    expect(h.canRedo).toBe(false);
  });
  it('drops the oldest beyond the limit', () => {
    const h = createHistory(0, { limit: 5 });
    for (let i = 1; i <= 10; i += 1) h.commit(i);
    expect(h.pastLength).toBe(5);
    for (let i = 0; i < 20; i += 1) h.undo();
    expect(h.present).toBe(5);
  });
  it('coalesces slider drags with the same key', () => {
    const h = createHistory(0);
    h.commit(1, { key: 'k', now: 1000 });
    h.commit(2, { key: 'k', now: 1100 });
    h.commit(3, { key: 'k', now: 1200 });
    expect(h.pastLength).toBe(1);
    h.undo();
    expect(h.present).toBe(0);
    h.commit(4, { key: 'k', now: 5000 });
    h.commit(5, { key: 'other', now: 5100 });
    expect(h.pastLength).toBe(2);
  });
  it('replace does not create a step', () => {
    const h = createHistory('a'); h.replace('b');
    expect(h.canUndo).toBe(false); expect(h.present).toBe('b');
  });
});

describe('project serialisation', () => {
  it('round-trips layers, effect stacks, masks and canvas', () => {
    let s = withLayers('a', 'b');
    s = M.addEffect(s, 'a', 'adjust-colors', { brightness: 12 }, 'fx1');
    s = M.updateLayer(s, 'b', { blend: 'multiply', opacity: 0.4, mask: { assetId: 'm1', invert: false, enabled: true }, shadow: { enabled: true, color: '#112233', blur: 5, offsetX: 1, offsetY: 2, opacity: 0.3 }, clip: true });
    s = M.addLayer(s, M.createTextLayer({ id: 't', text: 'Hello', curve: 40 }));
    s = M.addLayer(s, M.createShapeLayer({ id: 'sh', shape: 'arrow' }));
    s = M.addLayer(s, M.createGradientLayer({ id: 'g' }));
    s = M.setCanvas(s, { background: '#123456', transparent: true });
    const png = 'data:image/png;base64,AAAA';
    const assets = { a_a: { dataUrl: png, width: 400, height: 300, kind: 'image' }, a_b: { dataUrl: png, width: 400, height: 300, kind: 'image' }, m1: { dataUrl: png, width: 8, height: 8, kind: 'raster' } };
    const json = JSON.stringify(serializeProject(s, assets, { title: 'x' }));
    const back = parseProject(json);
    expect(back.state.canvas).toEqual(s.canvas);
    expect(back.state.layers).toEqual(s.layers);
    expect(back.state.selectedId).toBe(s.selectedId);
    expect(Object.keys(back.assets).sort()).toEqual(['a_a', 'a_b', 'm1']);
    // second round trip is stable
    const again = parseProject(JSON.stringify(serializeProject(back.state, back.assets)));
    expect(again.state).toEqual(back.state);
  });
  it('rejects bad files and missing assets', () => {
    expect(() => parseProject('nope')).toThrow(ProjectError);
    expect(() => parseProject({ format: 'other' })).toThrow(ProjectError);
    const s = withLayers('a');
    expect(() => parseProject(serializeProject(s, {}))).toThrow(/missing/);
  });
  it('sanitises unknown layers and bad numbers', () => {
    const s = withLayers('a');
    const p = serializeProject(s, { a_a: { dataUrl: 'data:image/png;base64,AA', width: 1, height: 1, kind: 'image' } });
    p.layers.push({ type: 'weird' }, { ...p.layers[0], id: 'z', opacity: 9, blend: 'nope', w: -5 });
    const out = parseProject(p);
    expect(out.state.layers).toHaveLength(2);
    expect(out.state.layers[1].opacity).toBe(1); expect(out.state.layers[1].blend).toBe('normal'); expect(out.state.layers[1].w).toBeGreaterThan(0);
  });
});

describe('collage layout', () => {
  const rectsOverlap = (a, b) => a.x < b.x + b.w - 1e-6 && b.x < a.x + a.w - 1e-6 && a.y < b.y + b.h - 1e-6 && b.y < a.y + a.h - 1e-6;
  it('has at least 6 templates', () => { expect(COLLAGE_TEMPLATES.length).toBeGreaterThanOrEqual(6); });
  COLLAGE_TEMPLATES.forEach((t) => {
    [[1080, 1080], [1920, 1080], [1080, 1920]].forEach(([W, H]) => {
      it(`${t.id} on ${W}x${H}: cells fit, never overlap, honour the gutter`, () => {
        const gutter = 24; const margin = 20;
        const cells = computeCells(t.id, W, H, { gutter, margin });
        expect(cells).toHaveLength(t.cells.length);
        cells.forEach((c) => { expect(c.x).toBeGreaterThanOrEqual(0); expect(c.y).toBeGreaterThanOrEqual(0); expect(c.x + c.w).toBeLessThanOrEqual(W + 1e-6); expect(c.y + c.h).toBeLessThanOrEqual(H + 1e-6); expect(c.w).toBeGreaterThan(0); });
        for (let i = 0; i < cells.length; i += 1) for (let j = i + 1; j < cells.length; j += 1) expect(rectsOverlap(cells[i], cells[j])).toBe(false);
        if (!t.polaroid) { // neighbours are exactly `gutter` apart
          for (let i = 0; i < cells.length; i += 1) for (let j = i + 1; j < cells.length; j += 1) {
            const a = cells[i]; const b = cells[j];
            const gapX = Math.max(b.x - (a.x + a.w), a.x - (b.x + b.w)); const gapY = Math.max(b.y - (a.y + a.h), a.y - (b.y + b.h));
            if (gapX > -1e-6 && gapY < 1e-6 && Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y) > 1) expect(gapX).toBeGreaterThanOrEqual(gutter - 1e-6);
          }
        }
      });
    });
  });
  it('crops photos to cover a cell without stretching', () => {
    const s = M.applyCollageToLayers(withLayers('a', 'b'), ['a', 'b'], computeCells('2-up', 1000, 1000, { gutter: 0, margin: 0 }), { radius: 12 });
    s.layers.forEach((l) => { expect(l.radius).toBe(12); const nat = l.nat; expect((nat.w * l.crop.w) / (nat.h * l.crop.h)).toBeCloseTo(l.w / l.h, 4); });
    expect(s.layers[0].x).toBeLessThan(s.layers[1].x);
  });
  it('coverCrop keeps the focus inside the picture', () => {
    const c = coverCrop(4000, 3000, 100, 100);
    expect(c.x + c.w).toBeLessThanOrEqual(1 + 1e-9); expect(c.h).toBe(1);
  });
});

describe('controls renderer helpers', () => {
  it('evaluates showWhen in / notIn', () => {
    expect(isControlVisible({}, {})).toBe(true);
    expect(isControlVisible({ showWhen: { key: 'a', in: ['x', 'y'] } }, { a: 'y' })).toBe(true);
    expect(isControlVisible({ showWhen: { key: 'a', in: ['x'] } }, { a: 'q' })).toBe(false);
    expect(isControlVisible({ showWhen: { key: 'a', notIn: ['x'] } }, { a: 'x' })).toBe(false);
    expect(isControlVisible({ showWhen: { key: 'a', notIn: ['x'] } }, { a: 'z' })).toBe(true);
  });
  it('builds defaults and effect keys for every engine tool', () => {
    expect(EFFECT_TOOLS.length).toBeGreaterThanOrEqual(13);
    EFFECT_TOOLS.forEach((t) => { expect(defaultsOf(t.controls || [])).toBeTypeOf('object'); });
    const l = img('a', { effects: [{ id: '1', slug: 'adjust-colors', values: { brightness: 5 }, enabled: true }] });
    const k1 = effectsKey(l);
    expect(k1).toContain('adjust-colors');
    expect(effectsKey({ ...l, effects: [{ ...l.effects[0], values: { brightness: 6 } }] })).not.toBe(k1);
    expect(effectsKey({ ...l, effects: [{ ...l.effects[0], enabled: false }] })).toBe('');
    expect(effectDefaults('adjust-colors')).toBeTypeOf('object');
  });
});

describe('blend + gradient helpers', () => {
  it('offers the 16 blend modes', () => {
    expect(BLEND_MODES).toHaveLength(16);
    ['normal', 'multiply', 'screen', 'overlay', 'darken', 'lighten', 'color-dodge', 'color-burn', 'hard-light', 'soft-light', 'difference', 'exclusion', 'hue', 'saturation', 'color', 'luminosity'].forEach((id) => expect(BLEND_MODES.some((b) => b.id === id)).toBe(true));
    expect(blendToOp('multiply')).toBe('multiply'); expect(blendToOp('normal')).toBe('source-over'); expect(blendToOp('zzz')).toBe('source-over');
  });
  it('normalises and samples stops', () => {
    const s = normalizeStops([{ offset: 1, color: '#ffffff' }, { offset: 0, color: '#000000' }]);
    expect(s[0].offset).toBe(0);
    expect(normalizeStops([]).length).toBe(2);
    expect(normalizeStops([{ offset: 0.4, color: '#fff' }]).length).toBe(2);
    expect(sampleStops(s, 0.5).rgb).toEqual([128, 128, 128]);
    const l = linearGradientLine(100, 100, 90);
    expect(l.x0).toBeCloseTo(0); expect(l.x1).toBeCloseTo(100); expect(l.y0).toBeCloseTo(50);
  });
});

describe('geometry', () => {
  const L = { x: 100, y: 100, w: 80, h: 40, rotation: 90 };
  it('maps points through rotation', () => {
    const p = fromLocal(L, 40, 0);
    expect(p.x).toBeCloseTo(100); expect(p.y).toBeCloseTo(140);
    const q = toLocal(L, p.x, p.y);
    expect(q.x).toBeCloseTo(40); expect(q.y).toBeCloseTo(0);
    expect(hitLayer(L, 100, 135)).toBe(true); expect(hitLayer(L, 135, 100)).toBe(false);
  });
  it('picks the top-most unlocked visible layer', () => {
    const a = { ...L, id: 'a', rotation: 0, visible: true, locked: false };
    const b = { ...a, id: 'b' }; const c = { ...a, id: 'c', locked: true };
    expect(pickLayer([a, b, c], 100, 100).id).toBe('b');
    expect(pickLayer([a, { ...b, visible: false }], 100, 100).id).toBe('a');
  });
  it('resizes keeping the opposite corner fixed and the aspect', () => {
    const r = resizeBox({ w: 100, h: 50 }, 'br', { x: 100, y: 50 }, { keepAspect: true });
    expect(r.w).toBeCloseTo(150); expect(r.h).toBeCloseTo(75); expect(r.dx).toBeCloseTo(25); expect(r.dy).toBeCloseTo(12.5);
    const free = resizeBox({ w: 100, h: 50 }, 'r', { x: 80, y: 0 });
    expect(free.w).toBeCloseTo(130); expect(free.h).toBe(50);
    const p = resizeLayer({ x: 0, y: 0, w: 100, h: 100, rotation: 0 }, 'br', { x: 100, y: 100 }, {});
    expect(p).toMatchObject({ w: 150, h: 150, x: 25, y: 25 });
    expect(resizeBox({ w: 10, h: 10 }, 'tl', { x: 50, y: 50 }, {}).w).toBeGreaterThanOrEqual(4);
  });
  it('rotates towards the pointer with snapping', () => {
    expect(rotationFromPoint({ x: 0, y: 0 }, { x: 10, y: 0 })).toBeCloseTo(90);
    expect(rotationFromPoint({ x: 0, y: 0 }, { x: 10, y: -1 }, 15)).toBe(90);
    expect(rotationFromPoint({ x: 0, y: 0 }, { x: 0, y: -10 })).toBeCloseTo(0);
  });
  it('maps canvas points to mask pixels (with flips)', () => {
    const l = { x: 100, y: 100, w: 200, h: 100, rotation: 0, flipX: false, flipY: false };
    expect(canvasToRasterPx(l, 0, 50, 100, 50)).toEqual({ x: 0, y: 0 });
    expect(canvasToRasterPx({ ...l, flipX: true }, 0, 50, 100, 50).x).toBeCloseTo(100);
  });
  it('snaps and anchors', () => {
    expect(snapToCanvasCenter(503, 100, 1000, 1000, 8)).toMatchObject({ x: 500, guideX: true, guideY: false });
    expect(anchorPosition({ w: 100, h: 50 }, 'bottom-right', 1000, 800, 20)).toEqual({ x: 930, y: 755 });
    expect(fitRectToAspect({ x: 0, y: 0, w: 400, h: 400 }, 2)).toEqual({ x: 0, y: 100, w: 400, h: 200 });
  });
});

describe('text layout, masks and brush maths', () => {
  const measure = (t) => t.length * 10;
  it('lays out straight multi-line and curved text', () => {
    const l = M.createTextLayer({ text: 'ab\nabcd', fontSize: 20 });
    const lay = layoutText(l, measure);
    expect(lay.items).toHaveLength(2); expect(lay.width).toBeGreaterThan(40);
    const curved = layoutText({ ...l, text: 'Hello', curve: 80 }, measure);
    expect(curved.items).toHaveLength(5);
    expect(curved.items[0].rot).toBeLessThan(0); expect(curved.items[4].rot).toBeGreaterThan(0);
    expect(curved.items[2].y).toBeLessThan(curved.items[0].y); // arch: middle is higher
    const bowl = layoutText({ ...l, text: 'Hello', curve: -80 }, measure);
    expect(bowl.items[2].y).toBeGreaterThan(bowl.items[0].y);
  });
  it('inverts and applies masks', () => {
    const d = new Uint8ClampedArray([1, 2, 3, 255, 1, 2, 3, 0]);
    expect(Array.from(invertMaskData(new Uint8ClampedArray(d)))).toEqual([1, 2, 3, 0, 1, 2, 3, 255]);
    const px = new Uint8ClampedArray([9, 9, 9, 200, 9, 9, 9, 200]);
    expect(Array.from(applyMaskData(new Uint8ClampedArray(px), new Uint8ClampedArray([0, 0, 0, 255, 0, 0, 0, 0]))).filter((_, i) => i % 4 === 3)).toEqual([200, 0]);
    expect(rasterSizeFor(4000, 2000, 1000)).toEqual({ width: 1000, height: 500 });
  });
  it('spaces brush dabs evenly across segments', () => {
    const a = dabPoints({ x: 0, y: 0 }, { x: 25, y: 0 }, 10);
    expect(a.pts.map((p) => p.x)).toEqual([10, 20]);
    const b = dabPoints({ x: 25, y: 0 }, { x: 45, y: 0 }, 10, a.carry);
    expect(b.pts.map((p) => p.x)).toEqual([30, 40]);
  });
});
