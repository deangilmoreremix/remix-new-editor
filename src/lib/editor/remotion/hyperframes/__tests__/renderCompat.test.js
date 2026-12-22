import { describe, it, expect } from 'vitest';
import { parseRadialMask, radialMaskCanvasPlan, parseRepeatingLinear } from '../renderCompat.js';

describe('radial-gradient mask to SVG', () => {
  it('parses the starfield mask (circle 230px, stops beyond the ending shape)', () => {
    const g = parseRadialMask('radial-gradient(230px, rgba(0, 0, 0, 0) 0px, rgba(0, 0, 0, 0) 230px, rgb(0, 0, 0) 653px)', 1920, 1080);
    expect(g.cx).toBe(960); expect(g.cy).toBe(540); expect(g.rx).toBe(230); expect(g.ry).toBe(230);
    expect(g.stops.map((s) => [s.pos, s.alpha])).toEqual([[0, 0], [230, 0], [653, 1]]);
  });
  it('parses an ellipse with px radii and a % position', () => {
    const g = parseRadialMask('radial-gradient(1100px 620px at 50% 42%, rgb(0, 0, 0) 0%, rgba(0, 0, 0, 0) 78%)', 1920, 1080);
    expect([g.rx, g.ry, g.cx]).toEqual([1100, 620, 960]); expect(g.cy).toBeCloseTo(453.6);
    expect(g.stops[1].pos).toBeCloseTo(858);
  });
  it('percent radii are of the box; default size is farthest-corner; stops without a position are spread', () => {
    const g = parseRadialMask('radial-gradient(70% 60% at 50% 45%, rgb(0, 0, 0) 20%, rgba(0, 0, 0, 0) 75%)', 1000, 500);
    expect([g.rx, g.ry]).toEqual([700, 300]);
    const d = parseRadialMask('radial-gradient(circle at 30% 20%, rgb(0, 0, 0), rgb(0, 0, 0, 0.5), rgba(0, 0, 0, 0))', 1000, 500);
    expect(d.rx).toBeCloseTo(Math.hypot(700, 400)); expect(d.stops[1].pos).toBeCloseTo(d.rx / 2);
    expect(parseRadialMask('radial-gradient(closest-side, rgb(0, 0, 0) 50%, rgba(0, 0, 0, 0))', 400, 300).rx).toBe(150);
  });
  it('rejects things it cannot express', () => {
    expect(parseRadialMask('linear-gradient(red, blue)', 10, 10)).toBeNull();
    expect(parseRadialMask('none', 10, 10)).toBeNull();
    expect(parseRadialMask('radial-gradient(circle at 10px 10px, var(--x), blue)', 10, 10)).toBeNull();
  });
  it('plans canvas stops so the gradient covers the far stop', () => {
    const p = radialMaskCanvasPlan('radial-gradient(230px, rgba(0, 0, 0, 0) 0px, rgba(0, 0, 0, 0) 230px, rgb(0, 0, 0) 653px)', 1920, 1080);
    expect(p.last).toBe(653); expect(p.squash).toBe(1);
    expect(p.stops[1].offset).toBeCloseTo(230 / 653); expect(p.stops[2].offset).toBe(1);
  });
});

describe('repeating-linear-gradient parsing (ruled paper)', () => {
  it('parses a computed stripe gradient', () => {
    const g = parseRepeatingLinear('repeating-linear-gradient(180deg, rgba(0, 0, 0, 0) 0px, rgba(0, 0, 0, 0) 86px, rgba(201, 183, 149, 0.7) 86px, rgba(201, 183, 149, 0.7) 88.5px)');
    expect(g.angle).toBe(180); expect(g.period).toBe(88.5);
    expect(g.stops.map((s) => s.pos)).toEqual([0, 86, 86, 88.5]);
  });
  it('keywords, missing positions and unsupported forms', () => {
    expect(parseRepeatingLinear('repeating-linear-gradient(to right, red 0px, blue 10px)').angle).toBe(90);
    expect(parseRepeatingLinear('repeating-linear-gradient(to top right, red 0px, blue 10px)')).toBeNull();
    expect(parseRepeatingLinear('repeating-linear-gradient(45deg, red, blue)')).toBeNull(); // last stop needs a length: nothing to repeat
    expect(parseRepeatingLinear('linear-gradient(red, blue)')).toBeNull();
    expect(parseRepeatingLinear('repeating-linear-gradient(0deg, red 0%, blue 10%)')).toBeNull(); // computed values are px
  });
});

import { parseLinearLayer, paintBucket, pseudoContentText, premultiplyGradient } from '../renderCompat.js';

describe('render compat helpers', () => {
  it('parseLinearLayer resolves % and px stops along the gradient line and keeps hard stops', () => {
    const g = parseLinearLayer('linear-gradient(180deg, rgb(0, 0, 0) 0px, rgb(0, 0, 0) 480px, rgba(0, 0, 0, 0) 480px)', 960, 540);
    expect(g.len).toBeCloseTo(540);
    expect(g.stops.map((s) => s.pos)).toEqual([0, 480, 480]);
    const p = parseLinearLayer('linear-gradient(90deg, red 10%, blue 90%)', 1000, 400);
    expect(p.stops.map((s) => s.pos)).toEqual([100, 900]);
    expect(parseLinearLayer('conic-gradient(red, blue)', 10, 10)).toBeNull();
  });
  it('paintBucket puts out-of-flow children behind / above the in-flow ones', () => {
    expect(paintBucket('static', 'auto')).toBeNull();
    expect(paintBucket('absolute', '-1').bucket).toBe(-1);
    expect(paintBucket('absolute', 'auto').bucket).toBe(0);
    expect(paintBucket('fixed', '5')).toEqual({ bucket: 1, z: 5 });
  });
  it('pseudoContentText unquotes a computed content value', () => {
    expect(pseudoContentText('"abc"')).toBe('abc');
    expect(pseudoContentText('none')).toBeNull();
  });
});

describe('premultiplyGradient', () => {
  const stopsOf = (g) => [...g.matchAll(/rgba\(([^)]*)\) ([\d.]+)%/g)].map((m) => ({ rgba: m[1].split(',').map(Number), pos: +m[2] }));
  it('expands a colour -> partly transparent pair into premultiplied sub-stops', () => {
    const out = premultiplyGradient('linear-gradient(180deg, rgb(200, 80, 160) 0%, rgba(0, 0, 0, 0.3) 100%)');
    const st = stopsOf(out);
    expect(st.length).toBe(9);
    expect(st[0]).toEqual({ rgba: [200, 80, 160, 1], pos: 0 });
    expect(st[8].rgba[3]).toBeCloseTo(0.3, 2); expect(st[8].pos).toBe(100);
    // halfway: alpha .65 and the premultiplied colour 200 * 0.5 / 0.65 (not the straight blend 100)
    const mid = st[4];
    expect(mid.pos).toBe(50); expect(mid.rgba[3]).toBeCloseTo(0.65, 2); expect(mid.rgba[0]).toBe(Math.round((200 * 0.5) / 0.65));
  });
  it('keeps the colour of the opaque side when fading to transparent black', () => {
    const st = stopsOf(premultiplyGradient('radial-gradient(circle at 50% 50%, rgb(40, 201, 139) 0%, rgba(0, 0, 0, 0) 70%)'));
    for (const s of st.slice(0, -1)) expect(s.rgba.slice(0, 3)).toEqual([40, 201, 139]);
    expect(st[st.length - 1].pos).toBe(70);
  });
  it('leaves gradients with one alpha, hard stops and non-gradients alone', () => {
    const g = 'linear-gradient(90deg, rgb(1, 2, 3) 0%, rgb(4, 5, 6) 100%)';
    expect(premultiplyGradient(g)).toBe(g);
    expect(premultiplyGradient('none')).toBe('none');
    const hard = 'linear-gradient(90deg, rgba(1, 2, 3, 0.5) 0%, rgba(1, 2, 3, 0.5) 50%, rgba(4, 5, 6, 0.5) 50%, rgba(4, 5, 6, 0.5) 100%)';
    expect(premultiplyGradient(hard)).toBe(hard);
  });
});

describe('applySvgDefsCompat', () => {
  it('copies a filter defined in another svg into the svg that references it, and replaces the copy on a re-run', async () => {
    const { applySvgDefsCompat, svgUrlRefs } = await import('../renderCompat.js');
    document.body.innerHTML = `<div id="r"><svg><defs><filter id="grain"><feTurbulence/></filter><linearGradient id="g"/></defs></svg>
      <svg id="v"><rect filter="url(#grain)" fill="url('#g')" width="10" height="10"/><circle fill="red" r="3"/></svg><svg id="own"><defs><filter id="grain"/></defs><rect filter="url(#grain)"/></svg></div>`;
    const root = document.getElementById('r');
    expect([...svgUrlRefs(root.querySelector('rect'))].sort()).toEqual(['g', 'grain']);
    expect(applySvgDefsCompat(root, document)).toBe(2);
    expect(document.querySelectorAll('#v defs[data-hf-defs] > *').length).toBe(2);
    expect(document.querySelectorAll('#own defs[data-hf-defs]').length).toBe(0); // already defines its own
    expect(applySvgDefsCompat(root, document)).toBe(2); // re-run: still exactly two copies
    expect(document.querySelectorAll('#v defs[data-hf-defs] > *').length).toBe(2);
  });
});

describe('applySvgBoxCompat', () => {
  it('only touches an absolute, inset-0, overflow-visible svg without size or viewBox', async () => {
    const { applySvgBoxCompat } = await import('../renderCompat.js');
    document.body.innerHTML = `<div id="r"><svg id="a" style="position:absolute;top:0px;right:0px;bottom:0px;left:0px;overflow:visible"></svg><svg id="b" viewBox="0 0 10 10" style="position:absolute;top:0px;right:0px;bottom:0px;left:0px;overflow:visible"></svg><svg id="c" width="40" style="position:absolute;top:0px;right:0px;bottom:0px;left:0px;overflow:visible"></svg><svg id="d" style="position:absolute;top:0px;right:0px;bottom:0px;left:0px"></svg></div>`;
    expect(applySvgBoxCompat(document.getElementById('r'))).toBe(1);
    expect(document.getElementById('a').style.width).toBe('100%');
    for (const id of ['b', 'c']) expect(document.getElementById(id).style.height).toBe('');
  });
});
