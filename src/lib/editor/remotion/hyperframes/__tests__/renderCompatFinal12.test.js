// Slice final12 (agent C): calc() mask stops, viewBox-only svg masks, svg clip-path transforms, tabular digit cells.
import { describe, it, expect } from 'vitest';
import { resolveCalcStops, parseLinearLayer, svgMaskFit, svgTransformMatrix, tabularCells, clipPathTarget } from '../renderCompat.js';

class FakeMatrix {
  constructor(init) { this.a = 1; this.b = 0; this.c = 0; this.d = 1; this.e = 0; this.f = 0; if (Array.isArray(init)) [this.a, this.b, this.c, this.d, this.e, this.f] = init; }
  translateSelf(x, y) { this.e += this.a * x + this.c * y; this.f += this.b * x + this.d * y; return this; }
  scaleSelf(x, y) { this.a *= x; this.b *= x; this.c *= y; this.d *= y; return this; }
}

describe('resolveCalcStops / parseLinearLayer', () => {
  it('turns calc(P% - Npx) into px along the gradient line', () => {
    expect(resolveCalcStops('#000 calc(100% - 80px)', 400)).toBe('#000 320.000px');
    expect(resolveCalcStops('transparent calc(50% + 10px)', 200)).toBe('transparent 110.000px');
  });
  it('parses the transcript-scroll fade mask', () => {
    const v = 'linear-gradient(to bottom, rgba(0, 0, 0, 0) 0px, rgb(0, 0, 0) 80px, rgb(0, 0, 0) calc(100% - 80px), rgba(0, 0, 0, 0) 100%)';
    const p = parseLinearLayer(v, 300, 600);
    expect(p).not.toBeNull();
    expect(p.stops.map((s) => Math.round(s.pos))).toEqual([0, 80, 520, 600]);
  });
});

describe('svgMaskFit', () => {
  const svg = (attrs) => `<svg xmlns="http://www.w3.org/2000/svg" ${attrs}><path d="M0 0"/></svg>`;
  it('fits a viewBox-only svg (contain, centred) like the browser', () => {
    const r = svgMaskFit(svg('viewBox="0 0 1080 1920"'), 960, 540);
    expect(r.h).toBeCloseTo(540); expect(r.w).toBeCloseTo(303.75); expect(r.x).toBeCloseTo((960 - 303.75) / 2); expect(r.y).toBe(0);
  });
  it('stretches when the svg has a width or height, preserveAspectRatio none, or no viewBox', () => {
    for (const a of ['width="10" height="10" viewBox="0 0 10 20"', 'viewBox="0 0 10 20" preserveAspectRatio="none"', '']) expect(svgMaskFit(svg(a), 100, 50)).toEqual({ x: 0, y: 0, w: 100, h: 50 });
  });
});

describe('svgTransformMatrix', () => {
  it('reads the morph-shape transform list (space separated numbers)', () => {
    const m = svgTransformMatrix('translate(960 540) scale(1500) translate(-0.5 -0.5)', FakeMatrix);
    expect(m.a).toBe(1500); expect(m.d).toBe(1500); expect(m.e).toBeCloseTo(960 - 750); expect(m.f).toBeCloseTo(540 - 750);
  });
  it('returns an identity for none and null for unknown syntax', () => {
    expect(svgTransformMatrix('', FakeMatrix).a).toBe(1);
    expect(svgTransformMatrix('wobble(3)', FakeMatrix)).toBeNull();
  });
});

describe('tabularCells', () => {
  it('keeps only the digit positions with a measured width', () => {
    expect(tabularCells('1,2 x', [30, 10, 31, 8, 9])).toEqual([{ i: 0, width: 30 }, { i: 2, width: 31 }]);
    expect(tabularCells('12', [0, NaN])).toEqual([]);
  });
});

describe('clipPathTarget', () => {
  it('finds the clipPath a computed url(#id) points at', () => {
    const doc = document.implementation.createHTMLDocument('x');
    doc.body.innerHTML = '<svg><clipPath id="c1"><path d="M0 0"/></clipPath></svg><div id="t"></div>';
    const el = doc.getElementById('t');
    expect(clipPathTarget(el, 'url("#c1")')?.id).toBe('c1');
    expect(clipPathTarget(el, 'url(#nope)')).toBeNull();
    expect(clipPathTarget(el, 'inset(0px)')).toBeNull();
  });
});
