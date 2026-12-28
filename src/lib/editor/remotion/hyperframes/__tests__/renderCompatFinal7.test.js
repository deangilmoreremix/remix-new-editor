// Slice final7: unit tests for the render-time compat that jsdom can check (the sized-tile bake, the swarm picture, px gradient stops,
// layered masks, paint order with a positioned in-flow sibling, an svg that is sized only by CSS). jsdom has no layout and no canvas:
// offsetWidth / offsetHeight are stubbed from `data-w` / `data-h`, and a recording 2d context stands in for the canvas.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { applyBackgroundCompat, applySwarmCompat, applySvgBoxCompat, applyPaintOrderCompat, applyMaskCompat, bakeMaskLayers, applyZeroClipCompat, applyBehindBackgroundCompat, applyBoxShadowSpreadCompat, shadowGhostPicture } from '../renderCompat.js';

const calls = [];
let canvases;
// jsdom's getComputedStyle neither parses gradients nor fills in initial values; this stand-in reads the element's own style attribute (kebab or camel
// case) and answers the browser's initial value for everything else, which is all the compat passes look at.
const INITIAL = { position: 'static', zIndex: 'auto', boxShadow: 'none', backgroundImage: 'none', backgroundColor: 'rgba(0, 0, 0, 0)', backgroundSize: 'auto', backgroundRepeat: 'repeat', backgroundPosition: '0% 0%', backgroundClip: 'border-box', filter: 'none', borderTopWidth: '0px', mixBlendMode: 'normal', transform: 'none', transformOrigin: '50% 50%', opacity: '1', maskImage: 'none', webkitMaskImage: 'none', borderTopLeftRadius: '0px', overflowX: 'visible', overflow: 'visible', display: 'block', top: 'auto', right: 'auto', bottom: 'auto', left: 'auto', width: 'auto', height: 'auto' };
const fakeComputed = (el) => {
  const own = {};
  for (const decl of (el.getAttribute?.('style') ?? '').split(/;(?![^(]*\))/)) {
    const i = decl.indexOf(':'); if (i < 0) continue;
    own[decl.slice(0, i).trim().replace(/-([a-z])/g, (_, c) => c.toUpperCase())] = decl.slice(i + 1).trim();
  }
  if (own.overflow) own.overflowX ??= own.overflow;
  if (own.inset) for (const k of ['top', 'right', 'bottom', 'left']) own[k] ??= own.inset;
  return new Proxy({}, { get: (t, k) => (k in own ? own[k] : k in INITIAL ? INITIAL[k] : '') });
};
const ctx = () => new Proxy({}, {
  get: (t, k) => {
    if (k === 'createPattern') return (c, rep) => { calls.push(['createPattern', c.width, c.height, rep]); return 'PATTERN'; };
    if (k === 'createLinearGradient' || k === 'createRadialGradient') return () => ({ addColorStop() {} });
    if (k in t) return t[k];
    return (...a) => { calls.push([String(k), ...a]); };
  },
  set: (t, k, v) => { t[k] = v; if (k === 'fillStyle') calls.push(['fillStyle', v]); return true; },
});

beforeEach(() => {
  calls.length = 0; canvases = [];
  Object.defineProperty(HTMLElement.prototype, 'offsetWidth', { configurable: true, get() { return Number(this.dataset?.w ?? 0); } });
  Object.defineProperty(HTMLElement.prototype, 'offsetHeight', { configurable: true, get() { return Number(this.dataset?.h ?? 0); } });
  vi.stubGlobal('DOMMatrix', class { constructor(v) { const m = /rotate\(([-\d.]+)deg\)/.exec(v) ?? []; const a = ((Number(m[1]) || 0) * Math.PI) / 180; Object.assign(this, { a: Math.cos(a), b: Math.sin(a), c: -Math.sin(a), d: Math.cos(a), e: 0, f: 0 }); } });
  vi.spyOn(window, 'getComputedStyle').mockImplementation(fakeComputed);
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function () { canvases.push(this); return ctx(); });
  vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockImplementation(function () { return `data:image/png;base64,${this.width}x${this.height}`; });
});
afterEach(() => {
  vi.restoreAllMocks(); vi.unstubAllGlobals();
  delete HTMLElement.prototype.offsetWidth; delete HTMLElement.prototype.offsetHeight;
  document.body.innerHTML = '';
});

describe('sized background tile bake (applyBackgroundCompat, slice final5 behaviour)', () => {
  const html = '<div id="r" data-w="200" data-h="100" style="background-color:rgb(10,20,30);background-image:radial-gradient(circle, rgba(255,255,255,0.5) 1px, transparent 1px);background-size:20px 20px"></div>';
  it('draws ONE tile of the layer size and repeats it over the whole box through a pattern, under the background colour', () => {
    document.body.innerHTML = html;
    const r = document.getElementById('r');
    expect(applyBackgroundCompat(r, {}, document)).toBe(1);
    const sizes = canvases.map((c) => `${c.width}x${c.height}`);
    expect(sizes).toContain('20x20'); // the tile
    expect(sizes).toContain('200x100'); // the box
    expect(calls.some((c) => c[0] === 'createPattern' && c[1] === 20 && c[2] === 20 && c[3] === 'repeat')).toBe(true);
    expect(calls.some((c) => c[0] === 'fillStyle' && /rgb\(10, ?20, ?30\)/.test(c[1]))).toBe(true); // the background colour is kept under the tile
    const img = r.querySelector(':scope > img[data-hf-bg]');
    expect(img).not.toBeNull(); expect(img.getAttribute('src')).toBe('data:image/png;base64,200x100');
    expect(r.style.backgroundImage).toBe('none');
  });
  it('is idempotent: a second pass with the same background changes nothing', () => {
    document.body.innerHTML = html;
    const r = document.getElementById('r');
    applyBackgroundCompat(r, {}, document);
    const before = canvases.length;
    expect(applyBackgroundCompat(r, {}, document)).toBe(0);
    expect(canvases.length).toBe(before);
    expect(r.querySelectorAll('img[data-hf-bg]').length).toBe(1);
  });
  it('leaves a tile that is not drawn from 0 0 alone', () => {
    document.body.innerHTML = html.replace('background-size:20px 20px', 'background-size:20px 20px;background-position:5px 5px');
    expect(applyBackgroundCompat(document.getElementById('r'), {}, document)).toBe(0);
  });
});

describe('single linear gradient with px stops (slice final7)', () => {
  it('is baked, because the renderer reads px stop positions as an even ramp over the box', () => {
    document.body.innerHTML = '<div id="r" data-w="400" data-h="40" style="background-image:linear-gradient(to right, rgba(0,0,0,0) 100px, rgb(255,0,0) 150px)"></div>';
    expect(applyBackgroundCompat(document.getElementById('r'), {}, document)).toBe(1);
    expect(document.querySelector('#r > img[data-hf-bg]')).not.toBeNull();
  });
  it('leaves a gradient with % stops to the renderer', () => {
    document.body.innerHTML = '<div id="r" data-w="400" data-h="40" style="background-image:linear-gradient(to right, rgb(255,255,255) 25%, rgb(255,0,0) 40%)"></div>';
    expect(applyBackgroundCompat(document.getElementById('r'), {}, document)).toBe(0);
  });
});

describe('swarm picture (applySwarmCompat, slice final5 behaviour)', () => {
  const swarm = (n, extra = '') => `<div id="r" data-w="300" data-h="200" style="position:relative">${Array.from({ length: n }, (_, i) => `<div data-w="4" data-h="2" style="position:absolute;left:${i}px;top:${i % 50}px;background-color:rgb(200,190,170);opacity:0.5;transform:rotate(${i}deg)"></div>`).join('')}${extra}</div>`;
  it('draws 150 plain boxes once into one canvas picture, hides them and puts the picture in their place', () => {
    document.body.innerHTML = swarm(160);
    const r = document.getElementById('r');
    expect(applySwarmCompat(r, document)).toBe(160);
    const img = r.querySelector(':scope > img[data-hf-swarm]');
    expect(img).not.toBeNull(); expect(img.getAttribute('src')).toBe('data:image/png;base64,300x200'); expect(img.style.width).toBe('300px');
    expect([...r.children].filter((c) => c.tagName === 'DIV' && c.style.display === 'none').length).toBe(160);
    expect(calls.filter((c) => c[0] === 'fill').length).toBe(160); // every box was filled into the picture
    expect(calls.some((c) => c[0] === 'fillStyle' && /rgb\(200, ?190, ?170\)/.test(c[1]))).toBe(true);
  });
  it('redraws only when a box changed', () => {
    document.body.innerHTML = swarm(160);
    const r = document.getElementById('r');
    for (const k of r.children) k.style.cssText = k.style.cssText; // as a component sets them (the browser's own serialisation), not as written in HTML
    applySwarmCompat(r, document);
    const filled = calls.filter((c) => c[0] === 'fill').length;
    applySwarmCompat(r, document);
    expect(calls.filter((c) => c[0] === 'fill').length).toBe(filled); // same signature: the picture is reused
    r.querySelector('div[data-hf-swarm-kid]').style.left = '99px';
    applySwarmCompat(r, document);
    expect(calls.filter((c) => c[0] === 'fill').length).toBe(filled + 160);
    expect(r.querySelectorAll(':scope > img[data-hf-swarm]').length).toBe(1);
  });
  it('does not take a box with content, and keeps a swarm below the threshold as it is', () => {
    document.body.innerHTML = swarm(149);
    expect(applySwarmCompat(document.getElementById('r'), document)).toBe(0);
    document.body.innerHTML = swarm(160).replace('<div data-w="4"', '<div data-w="4" data-x="1"').replace('></div>', '>t</div>');
    expect(applySwarmCompat(document.getElementById('r'), document)).toBe(159);
  });
});

describe('bakeMaskLayers (layered linear masks, slice final7)', () => {
  const layer = (a, b) => `linear-gradient(to right, rgb(0, 0, 0) ${a}%, rgba(0, 0, 0, 0) ${b}%)`;
  it('draws each layer into a tile of its mask-size at its mask-position and returns one canvas of the box', () => {
    const c = bakeMaskLayers(`${layer(20, 30)}, ${layer(60, 70)}`, '100% 50%, 100% 50%', '0% 0%, 0% 100%', 'no-repeat', 400, 200, document);
    expect(c).not.toBeNull(); expect(`${c.width}x${c.height}`).toBe('400x200');
    const draws = calls.filter((x) => x[0] === 'drawImage');
    expect(draws.length).toBe(2);
    // the last layer is drawn first (CSS: first layer on top); second layer at 100% of the free space (200 - 100 = 100), first at 0
    expect(draws[0].slice(2, 6)).toEqual([0, 100, 400, 100]); expect(draws[1].slice(2, 6)).toEqual([0, 0, 400, 100]);
    expect(canvases.some((x) => x.width === 400 && x.height === 100)).toBe(true); // each tile has the layer size
  });
  it('gives up (null) for a tiled smaller layer and for non-linear layers', () => {
    expect(bakeMaskLayers(`${layer(20, 30)}, ${layer(60, 70)}`, '20px 20px', '0% 0%', 'repeat', 400, 200, document)).toBeNull();
    expect(bakeMaskLayers(`${layer(20, 30)}, radial-gradient(circle, #000, transparent)`, '100% 100%', '0% 0%', 'no-repeat', 400, 200, document)).toBeNull();
    expect(bakeMaskLayers(layer(20, 30), '100% 100%', '0% 0%', 'no-repeat', 400, 200, document)).toBeNull(); // one layer is not its business
  });
  it('applyMaskCompat leaves an element without a mask alone', () => {
    document.body.innerHTML = '<div id="r" data-w="10" data-h="10"></div>';
    expect(applyMaskCompat(document.getElementById('r'), {}, document)).toBe(0);
  });
});

describe('paint order with a positioned in-flow sibling (slice final7)', () => {
  it('an absolute z-auto background written BEFORE a position:relative content wrapper stays below it', () => {
    document.body.innerHTML = '<div id="r"><div id="bg" style="position:absolute;inset:0"></div><div id="content" style="position:relative">text</div></div>';
    const r = document.getElementById('r');
    applyPaintOrderCompat(r);
    expect([...r.children].map((c) => c.id)).toEqual(['bg', 'content']);
  });
  it('an absolute z-auto badge written before a plain in-flow card still goes above it', () => {
    document.body.innerHTML = '<div id="r"><div id="badge" style="position:absolute"></div><div id="card">c</div></div>';
    const r = document.getElementById('r');
    applyPaintOrderCompat(r);
    expect([...r.children].map((c) => c.id)).toEqual(['card', 'badge']);
  });
  it('an absolute element written AFTER the relative wrapper stays after it', () => {
    document.body.innerHTML = '<div id="r"><div id="content" style="position:relative">t</div><div id="badge" style="position:absolute"></div></div>';
    const r = document.getElementById('r');
    applyPaintOrderCompat(r);
    expect([...r.children].map((c) => c.id)).toEqual(['content', 'badge']);
  });
});

describe('svg sized only by CSS (slice final7)', () => {
  it('gets width / height attributes from its computed px size, and a later size is refreshed', () => {
    document.body.innerHTML = '<div id="r"><svg id="s" style="position:absolute;width:1920px;height:1080px"><rect width="100%" height="100%"/></svg></div>';
    const r = document.getElementById('r'); const s = document.getElementById('s');
    expect(applySvgBoxCompat(r)).toBe(1);
    expect(s.getAttribute('width')).toBe('1920'); expect(s.getAttribute('height')).toBe('1080'); expect(s.hasAttribute('data-hf-sized')).toBe(true);
    s.style.width = '960px'; applySvgBoxCompat(r);
    expect(s.getAttribute('width')).toBe('960');
  });
  it('leaves an svg that has its own width attribute or a viewBox alone', () => {
    document.body.innerHTML = '<div id="r"><svg id="a" width="50" style="width:100px;height:100px"></svg><svg id="b" viewBox="0 0 10 10" style="width:100px;height:100px"></svg></div>';
    expect(applySvgBoxCompat(document.getElementById('r'))).toBe(0);
    expect(document.getElementById('a').getAttribute('width')).toBe('50');
  });
});

describe('overflow hidden on a box with no area (slice final7)', () => {
  const html = (w) => `<div id="r" data-w="500" data-h="300"><div id="box" data-w="${w}" data-h="300" style="position:absolute;overflow:hidden"><svg><rect/></svg></div></div>`;
  it('switches a clipping box with width 0 off, and gives it back when it has width', () => {
    document.body.innerHTML = html(0);
    const r = document.getElementById('r'); const box = document.getElementById('box');
    expect(applyZeroClipCompat(r)).toBe(1);
    expect(box.style.display).toBe('none');
    box.dataset.w = '120';
    expect(applyZeroClipCompat(r)).toBe(0);
    expect(box.style.display).toBe('');
    expect(box.hasAttribute('data-hf-zero-clip')).toBe(false);
  });
  it('leaves an empty box, a box without overflow clipping and the root alone', () => {
    document.body.innerHTML = '<div id="r" data-w="0" data-h="0" style="overflow:hidden"><div data-w="0" data-h="9" style="overflow:hidden"></div><div data-w="0" data-h="9">x</div></div>';
    expect(applyZeroClipCompat(document.getElementById('r'))).toBe(0);
  });
});

describe('negative z-index child behind its parent background (slice final7)', () => {
  const card = (parentStyle) => `<div id="r"><div id="card" style="position:relative;overflow:hidden;${parentStyle}"><div id="ring" style="position:absolute;z-index:-1;inset:0"></div><span>t</span></div></div>`;
  it('hides the child of a clipping parent with an opaque gradient background (the gradient-border idiom)', () => {
    document.body.innerHTML = card('background-image:linear-gradient(45deg, rgb(30, 58, 138), rgb(59, 130, 246))');
    const r = document.getElementById('r');
    expect(applyBehindBackgroundCompat(r)).toBe(1);
    expect(document.getElementById('ring').style.display).toBe('none');
    document.getElementById('card').style.backgroundImage = 'none';
    expect(applyBehindBackgroundCompat(r)).toBe(0); // the background is gone: the child is given back
    expect(document.getElementById('ring').style.display).toBe('');
  });
  it('keeps the child when the parent is a stacking context, does not clip, or has a translucent background', () => {
    for (const style of ['background-color:rgb(1,2,3);z-index:1', 'background-color:rgb(1,2,3);opacity:0.5', 'background-color:rgba(1,2,3,0.5)', 'background-image:linear-gradient(45deg, rgb(1,2,3), transparent)']) {
      document.body.innerHTML = card(style);
      expect(applyBehindBackgroundCompat(document.getElementById('r'))).toBe(0);
    }
    document.body.innerHTML = card('background-color:rgb(1,2,3)').replace('overflow:hidden;', '');
    expect(applyBehindBackgroundCompat(document.getElementById('r'))).toBe(0);
  });
});

describe('box-shadow spread ghosts (slice final7)', () => {
  const radii = [{ x: 50, y: 50 }, { x: 50, y: 50 }, { x: 50, y: 50 }, { x: 50, y: 50 }];
  it('shadowGhostPicture blurs the shadow in a canvas, cuts the element box out of it and pads by three sigma', () => {
    const r = shadowGhostPicture(document, { w: 100, h: 100, s: 20, x: 0, y: 0, blur: 20, color: 'rgba(255,255,255,0.5)', radii });
    expect(r.pad).toBe(31); // sigma 10 -> 3 * 10 + 1
    expect(`${canvases[0].width}x${canvases[0].height}`).toBe('202x202'); // 100 + 2 * 20 + 2 * 31
    expect(calls.some((c) => c[0] === 'roundRect' && c[1] === 31 && c[3] === 140)).toBe(true); // outer shape: border box grown by the spread
    expect(calls.some((c) => c[0] === 'roundRect' && c[1] === 51 && c[3] === 100)).toBe(true); // the hole: the element's own box
    expect(r.url).toMatch(/^data:image\/png/);
  });
  it('a percentage radius is read as a share of the box, so a round element gets a round (not a 50 px) ghost', () => {
    document.body.innerHTML = '<div id="r"><div id="ring" data-w="200" data-h="200" style="position:absolute;left:0;top:0;border-top-left-radius:50%;border-top-right-radius:50%;border-bottom-right-radius:50%;border-bottom-left-radius:50%;box-shadow:rgba(255, 255, 255, 0.5) 0px 0px 0px 10px"></div></div>';
    expect(applyBoxShadowSpreadCompat(document.getElementById('r'), document)).toBe(1);
    const ghost = document.querySelector('[data-hf-spread-ghost]');
    expect(ghost.style.borderRadius).toBe('110px 110px 110px 110px / 110px 110px 110px 110px'); // 50% of 200 + the 10 px spread (the old code gave 60px)
  });
});

describe('text-shadow parsing', () => {
  it('splits layers and ignores commas inside colours', async () => {
    const { parseTextShadows } = await import('../renderCompat.js');
    const l = parseTextShadows('rgba(255, 255, 255, 0.5) 0px 0px 4px, 2px 3px 8px #fff');
    expect(l).toHaveLength(2);
    expect(l[1].blur).toBe(8);
    expect(l[1].x).toBe(2);
    expect(l[1].y).toBe(3);
  });
  it('returns an empty list for none', async () => {
    const { parseTextShadows } = await import('../renderCompat.js');
    expect(parseTextShadows('none')).toHaveLength(0);
  });
});
