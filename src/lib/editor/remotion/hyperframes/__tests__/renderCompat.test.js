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

describe('applyVisibilityCompat (slice final5: never writes visibility back)', () => {
  it('hides with opacity only, and a word that React turns visible later stays visible', async () => {
    const { applyVisibilityCompat } = await import('../renderCompat.js');
    document.body.innerHTML = '<div id="r"><span id="w" style="visibility:hidden">a</span><span id="x" style="visibility:hidden;opacity:0.5">b</span></div>';
    const root = document.getElementById('r'); const w = document.getElementById('w'); const x = document.getElementById('x');
    expect(applyVisibilityCompat(root)).toBe(2);
    expect(w.style.opacity).toBe('0'); expect(w.style.visibility).toBe('hidden'); // the component's own inline visibility is untouched
    w.style.visibility = 'visible'; // what React writes when the word's frame comes (it never writes an unchanged prop again)
    expect(applyVisibilityCompat(root)).toBe(1);
    expect(w.style.visibility).toBe('visible'); expect(w.style.opacity).toBe(''); expect(w.hasAttribute('data-hf-vis')).toBe(false);
    expect(applyVisibilityCompat(root)).toBe(1); // idempotent; x still hidden
    expect(x.style.opacity).toBe('0');
    x.style.visibility = 'visible'; applyVisibilityCompat(root);
    expect(x.style.opacity).toBe('0.5'); // its own opacity comes back
  });
  it('keeps an opacity the component wrote while we held the element', async () => {
    const { applyVisibilityCompat } = await import('../renderCompat.js');
    document.body.innerHTML = '<div id="r"><span id="w" style="visibility:hidden">a</span></div>';
    const root = document.getElementById('r'); const w = document.getElementById('w');
    applyVisibilityCompat(root); w.style.opacity = '0.7'; w.style.visibility = 'visible';
    applyVisibilityCompat(root);
    expect(w.style.opacity).toBe('0.7');
  });
});

describe('applyForeignObjectCompat (slice final5)', () => {
  const build = () => {
    document.body.innerHTML = '<div id="r" style="position:relative"><svg id="s" width="800" height="450" viewBox="0 0 800 450" style="position:absolute;top:0;left:0"><circle cx="5" cy="5" r="5"/><foreignObject id="f" x="100" y="50" width="84" height="84" opacity="0.5"><div id="c">A</div></foreignObject></svg></div>';
    return document.getElementById('r');
  };
  it('moves the HTML out of the svg into an overlay with the foreignObject geometry and opacity, and keeps no foreignObject in the svg', async () => {
    const { applyForeignObjectCompat } = await import('../renderCompat.js');
    const root = build();
    expect(applyForeignObjectCompat(root, document)).toBe(1);
    expect(root.querySelectorAll('svg foreignObject').length).toBe(0); // nothing left that can taint the canvas
    const overlay = root.querySelector('[data-hf-fo]');
    expect(overlay).toBeTruthy(); expect(overlay.previousElementSibling.id).toBe('s');
    const box = overlay.querySelector('#c').parentElement;
    expect(box.style.left).toBe('100px'); expect(box.style.top).toBe('50px'); expect(box.style.width).toBe('84px'); expect(box.style.opacity).toBe('0.5');
  });
  it('is re-runnable: the component keeps updating the detached foreignObject and the overlay follows', async () => {
    const { applyForeignObjectCompat } = await import('../renderCompat.js');
    const root = build(); const fo = root.querySelector('foreignObject');
    applyForeignObjectCompat(root, document);
    fo.setAttribute('x', '300'); fo.setAttribute('opacity', '1');
    expect(applyForeignObjectCompat(root, document)).toBe(1);
    expect(root.querySelectorAll('[data-hf-fo]').length).toBe(1);
    const box = root.querySelector('#c').parentElement;
    expect(box.style.left).toBe('300px'); expect(box.style.opacity).toBe('1');
  });
  it('does nothing for an svg without foreignObject', async () => {
    const { applyForeignObjectCompat } = await import('../renderCompat.js');
    document.body.innerHTML = '<div id="r"><svg width="10" height="10"><rect width="5" height="5"/></svg></div>';
    expect(applyForeignObjectCompat(document.getElementById('r'), document)).toBe(0);
  });
});

describe('parseShadowLayer / paint order (slice final5)', () => {
  it('reads the spread of a computed box-shadow', async () => {
    const { parseShadowLayer } = await import('../renderCompat.js');
    expect(parseShadowLayer('rgb(255, 255, 255) 0px 0px 0px 3000px')).toEqual({ color: 'rgb(255, 255, 255)', x: 0, y: 0, blur: 0, spread: 3000, inset: false });
    expect(parseShadowLayer('rgba(0, 0, 0, 0.5) 2px 4px 10px 6px inset')).toMatchObject({ x: 2, y: 4, blur: 10, spread: 6, inset: true });
    expect(parseShadowLayer('rgba(0, 0, 0, 0.5) 0px 8px 32px 0px').spread).toBe(0);
    expect(parseShadowLayer('nonsense')).toBeNull();
  });
  it('an absolute z-index 0 background goes behind an in-flow relative z-index 1 content layer', async () => {
    const { applyPaintOrderCompat } = await import('../renderCompat.js');
    document.body.innerHTML = '<div id="r"><div id="content" style="position:relative;z-index:1">text</div><div id="bg" style="position:absolute;top:0;left:0;z-index:0"></div></div>';
    const r = document.getElementById('r');
    applyPaintOrderCompat(r);
    expect([...r.children].map((c) => c.id)).toEqual(['bg', 'content']);
  });
  it('without such a layer an absolute z-index 0 element still goes above the in-flow children', async () => {
    const { applyPaintOrderCompat } = await import('../renderCompat.js');
    document.body.innerHTML = '<div id="r"><div id="badge" style="position:absolute;z-index:0"></div><div id="card">c</div></div>';
    const r = document.getElementById('r');
    applyPaintOrderCompat(r);
    expect([...r.children].map((c) => c.id)).toEqual(['card', 'badge']);
  });
});

describe('svg style inlining / swarm of boxes (slice final5)', () => {
  it('inlines the paint of a shape that comes from a stylesheet rule, and removes it again when re-run', async () => {
    const { applySvgStyleCompat } = await import('../renderCompat.js');
    document.body.innerHTML = '<style>.s{fill:rgb(1,2,3);stroke:rgb(4,5,6)}</style><div id="r"><svg width="10" height="10"><rect class="s" width="5" height="5"/></svg></div>';
    const r = document.getElementById('r'); const rect = r.querySelector('rect');
    expect(applySvgStyleCompat(r)).toBe(1);
    expect(rect.style.fill.replace(/ /g, '')).toBe('rgb(1,2,3)'); expect(rect.style.stroke.replace(/ /g, '')).toBe('rgb(4,5,6)');
    expect(rect.style.visibility).toBe('');
    rect.classList.remove('s'); applySvgStyleCompat(r);
    expect(rect.style.fill).toBe('');
  });
  it('does not freeze the paint of a template a <use> instantiates (the <use> supplies it by inheritance)', async () => {
    const { applySvgStyleCompat } = await import('../renderCompat.js');
    document.body.innerHTML = '<div id="r"><svg width="10" height="10"><defs><path id="seg" d="M0 0L5 5" fill="none"/></defs><use href="#seg" stroke="red"/></svg></div>';
    const r = document.getElementById('r');
    applySvgStyleCompat(r);
    expect(r.querySelector('#seg').style.stroke).toBe('');
  });
  it('leaves a parent with fewer than 150 boxes alone', async () => {
    const { applySwarmCompat } = await import('../renderCompat.js');
    document.body.innerHTML = '<div id="r" style="position:relative;width:100px;height:100px"><div style="position:absolute;width:2px;height:2px"></div></div>';
    expect(applySwarmCompat(document.getElementById('r'), document)).toBe(0);
  });
});
