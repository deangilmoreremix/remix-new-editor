import { describe, it, expect, beforeEach } from 'vitest';
import { rgbaColorFunctions, explicitEndStops, premultiplyGradient, parseConic, applyTextShadowAlphaCompat, applyPerspectiveCompat, applySvgFontCompat } from '../renderCompat.js';
import { withoutAncestorScale } from '../BlockClip.jsx';

describe('final8 render compat: colour functions in gradients', () => {
  it('rewrites color(srgb ...) (what Chrome returns for color-mix) to rgba', () => {
    const v = 'radial-gradient(color(srgb 0.375373 0.886118 0.561725) 0%, color(srgb 0.290196 0.870588 0.501961 / 0.42) 48%, rgba(0, 0, 0, 0) 76%)';
    expect(rgbaColorFunctions(v)).toBe('radial-gradient(rgba(96, 226, 143, 1) 0%, rgba(74, 222, 128, 0.42) 48%, rgba(0, 0, 0, 0) 76%)');
  });
  it('leaves plain rgb gradients alone', () => {
    const v = 'linear-gradient(rgb(1, 2, 3), rgba(4, 5, 6, 0.5))';
    expect(rgbaColorFunctions(v)).toBe(v);
  });
});

describe('final8 render compat: gradient stop positions', () => {
  it('writes the missing first and last positions when a middle stop has one', () => {
    expect(explicitEndStops('linear-gradient(135deg, rgb(29, 78, 216), rgb(124, 58, 237) 50%, rgb(219, 39, 119))'))
      .toBe('linear-gradient(135deg, rgb(29, 78, 216) 0%, rgb(124, 58, 237) 50%, rgb(219, 39, 119) 100%)');
  });
  it('does nothing for two stops, explicit ends, repeating or px gradients', () => {
    const same = ['linear-gradient(rgb(1, 1, 1), rgb(3, 3, 3))', 'linear-gradient(rgb(1, 1, 1) 0%, rgb(2, 2, 2) 50%, rgb(3, 3, 3) 100%)', 'repeating-linear-gradient(rgb(1, 1, 1), rgb(2, 2, 2) 10px, rgb(3, 3, 3))', 'linear-gradient(rgb(1, 1, 1), rgb(2, 2, 2) 10px, rgb(3, 3, 3))'];
    for (const v of same) expect(explicitEndStops(v)).toBe(v);
  });
  it('treats a 0px first stop as unit-less so a % gradient with transparency is premultiplied', () => {
    const out = premultiplyGradient('radial-gradient(circle at 18% 20%, rgb(240, 211, 166) 0px, rgba(0, 0, 0, 0) 31%)');
    expect(out).toContain('rgba(240, 211, 166, 0.875) 3.875%');
  });
});

describe('final8 render compat: conic gradients', () => {
  it('parses the computed value of the progress ring', () => {
    const c = parseConic('conic-gradient(from -90deg, rgb(53, 214, 160) 0%, rgb(53, 214, 160) 40%, rgb(27, 41, 56) 40%, rgb(27, 41, 56) 100%)', 200, 200);
    expect(c.from).toBe(-90); expect([c.cx, c.cy]).toEqual([100, 100]);
    expect(c.stops.map((s) => s.at)).toEqual([0, 0.4, 0.4, 1]);
  });
  it('parses an explicit centre, angle stops and a double position', () => {
    const c = parseConic('conic-gradient(from 0.25turn at 25% 75%, rgb(1, 1, 1) 0deg 90deg, rgb(2, 2, 2) 90deg)', 400, 200);
    expect(c.from).toBe(90); expect([c.cx, c.cy]).toEqual([100, 150]);
    expect(c.stops.map((s) => s.at)).toEqual([0, 0.25, 0.25]);
  });
  it('rejects what it cannot read', () => {
    expect(parseConic('linear-gradient(red, blue)', 10, 10)).toBeNull();
    expect(parseConic('conic-gradient(rgb(1, 1, 1))', 10, 10)).toBeNull();
  });
});

describe('final8 render compat: translucent text with a text-shadow', () => {
  let host;
  beforeEach(() => { document.body.innerHTML = ''; host = document.createElement('div'); document.body.appendChild(host); });
  it('lowers the alpha so that the renderer\'s double draw adds up to the authored alpha, and restores it', () => {
    host.innerHTML = '<div id="t" style="color: rgba(244, 242, 236, 0.32); text-shadow: 0 2px 18px rgba(0,0,0,.4)">faint</div>';
    const t = host.querySelector('#t');
    expect(applyTextShadowAlphaCompat(host)).toBe(1);
    const a = parseFloat(/,\s*([\d.]+)\)$/.exec(t.style.color)[1]);
    expect(1 - (1 - a) ** 2).toBeCloseTo(0.32, 2);
    t.style.color = 'rgba(244, 242, 236, 0.5)'; // the block's own script writes a new colour: that one wins on the next pass
    expect(applyTextShadowAlphaCompat(host)).toBe(1);
    expect(1 - (1 - parseFloat(/,\s*([\d.]+)\)$/.exec(t.style.color)[1])) ** 2).toBeCloseTo(0.5, 2);
  });
  it('leaves opaque text and text without a shadow alone', () => {
    host.innerHTML = '<div style="color: rgb(1, 2, 3); text-shadow: 0 2px 4px #000">a</div><div style="color: rgba(1, 2, 3, 0.4)">b</div>';
    expect(applyTextShadowAlphaCompat(host)).toBe(0);
  });
});

describe('final8 render compat: scenes that need a real browser', () => {
  it('3D and svg font passes are no-ops on a plain tree', () => {
    const d = document.createElement('div'); d.innerHTML = '<div><svg><rect/></svg></div>';
    expect(applyPerspectiveCompat(d)).toBe(0);
    expect(applySvgFontCompat(d, document)).toBe(0);
  });
});

describe('final8 BlockClip: measuring inside a scaled player', () => {
  it('suspends ancestor transforms while the callback runs and puts them back', async () => {
    const outer = document.createElement('div'); outer.style.transform = 'scale(0.5)';
    const inner = document.createElement('div'); outer.appendChild(inner); document.body.appendChild(outer);
    let seen;
    await withoutAncestorScale(inner, async () => { seen = outer.style.transform; });
    expect(seen).toBe('none');
    expect(outer.style.transform).toBe('scale(0.5)');
  });
});
