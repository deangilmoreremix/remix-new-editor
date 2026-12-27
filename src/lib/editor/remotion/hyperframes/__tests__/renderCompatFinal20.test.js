// @vitest-environment jsdom
import { describe, it, expect, afterEach } from 'vitest';
import {
  baselineSnapDelta, matrixIsGridNeutral, applyTextBaselineSnapCompat, applyRenderCompatFinal20, maskCanvasSize, maskScaleFor, maskCanvasUrl, backdropScaleFix, applyBackdropScaleCompat,
} from '../renderCompatFinal20.js';

afterEach(() => { document.body.innerHTML = ''; });

describe('final20: baseline snap arithmetic', () => {
  it('moves a baseline onto the whole local pixel (half rounds up, like the 268.5 -> 269 probe)', () => {
    expect(baselineSnapDelta(0, 268.5)).toBeCloseTo(0.5, 5);
    expect(baselineSnapDelta(0, 268.3)).toBeCloseTo(-0.3, 2);
    expect(baselineSnapDelta(0, 268.8)).toBeCloseTo(0.2, 2);
  });
  it('leaves a baseline that is already on the grid alone', () => {
    expect(baselineSnapDelta(0, 112)).toBe(0);
    expect(baselineSnapDelta(0, 112.004)).toBe(0); // below 1/64 px
  });
  it('counts the fractional origin of the transformed box', () => {
    expect(baselineSnapDelta(0.5, 10)).toBeCloseTo(0.5, 5); // 10.5 -> 11
    expect(baselineSnapDelta(-0.25, 10.25)).toBe(0); // 10.0
  });
});

describe('final20: which transforms keep the pixel grid', () => {
  it('only scale 1 with whole-pixel translation is neutral', () => {
    expect(matrixIsGridNeutral({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 })).toBe(true);
    expect(matrixIsGridNeutral({ a: 1, b: 0, c: 0, d: 1, e: 12, f: -3 })).toBe(true);
    expect(matrixIsGridNeutral({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 2.7 })).toBe(false);
    expect(matrixIsGridNeutral({ a: 2.4, b: 0, c: 0, d: 2.4, e: 0, f: 0 })).toBe(false);
    expect(matrixIsGridNeutral({ a: 1, b: 0.1, c: -0.1, d: 1, e: 0, f: 0 })).toBe(false);
  });
});

describe('final20: the pass (jsdom has no layout, so it must be a safe no-op there)', () => {
  it('changes nothing without layout and leaves no marks', () => {
    const root = document.createElement('div');
    root.innerHTML = '<div style="transform: scale(2.4)"><span id="t" style="position: relative; top: 3px">Hello</span></div>';
    document.body.appendChild(root);
    expect(applyTextBaselineSnapCompat(root)).toBe(0);
    expect(applyRenderCompatFinal20(root)).toBe(0);
    const t = root.querySelector('#t');
    expect(t.style.top).toBe('3px');
    expect(t.hasAttribute('data-hf20-bs')).toBe(false);
  });
  it('gives back a shift left by an earlier pass', () => {
    const root = document.createElement('div');
    root.innerHTML = '<span id="t" data-hf20-bs=\'{"p":"","t":""}\' style="position: relative; top: 0.5px">x</span>';
    document.body.appendChild(root);
    applyTextBaselineSnapCompat(root);
    const t = root.querySelector('#t');
    expect(t.hasAttribute('data-hf20-bs')).toBe(false);
    expect(t.style.top).toBe('');
    expect(t.style.position).toBe('');
  });
  it('tolerates a null root', () => {
    expect(applyRenderCompatFinal20(null)).toBe(0);
  });
});

describe('final20: masks under a scaled ancestor', () => {
  it('only an up-scale needs the larger mask canvas, and it stays within sane limits', () => {
    expect(maskCanvasSize(584, 92, 1)).toBeNull();
    expect(maskCanvasSize(584, 92, 0.5)).toBeNull();
    expect(maskCanvasSize(584, 92, 1.2)).toEqual({ cw: 701, ch: 111 });
    expect(maskCanvasSize(584, 92, 1.5)).toEqual({ cw: 876, ch: 138 });
    expect(maskCanvasSize(584, 92, 2.4)).toBeNull();
    expect(maskCanvasSize(9000, 9000, 2)).toBeNull();
  });
  it('maskScaleFor reads 1 without layout / transforms', () => {
    const el = document.createElement('div'); document.body.appendChild(el);
    expect(maskScaleFor(el)).toBe(1);
    expect(maskScaleFor(null)).toBe(1);
  });
  it('maskCanvasUrl falls back to the plain PNG when there is nothing to correct', () => {
    const el = document.createElement('div'); document.body.appendChild(el);
    const canvas = { toDataURL: (t) => `data:${t};plain` };
    expect(maskCanvasUrl(el, canvas, 100, 40, document)).toBe('data:image/png;plain');
    expect(maskCanvasUrl(el, canvas, 0, 0, document)).toBe('data:image/png;plain');
  });
});

describe('final20: backdrop picture under a scaled glass element', () => {
  it('scales the clone by root scale over wrapper scale and ignores equal scales', () => {
    expect(backdropScaleFix(1, 1)).toBeNull();
    expect(backdropScaleFix(2.4, 2.4001)).toBeNull();
    expect(backdropScaleFix(1.2, 0.8).k).toBeCloseTo(1.5, 6);
    expect(backdropScaleFix(0, 1)).toBeNull();
  });
  it('a pass without wrappers is a no-op', () => {
    const root = document.createElement('div'); root.innerHTML = '<p>x</p>'; document.body.appendChild(root);
    expect(applyBackdropScaleCompat(root)).toBe(0);
  });
});
