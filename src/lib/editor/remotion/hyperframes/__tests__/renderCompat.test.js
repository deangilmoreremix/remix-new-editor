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

import { parseLinearLayer, paintBucket, pseudoContentText } from '../renderCompat.js';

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
