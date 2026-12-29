import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { join, relative } from 'node:path';
import { makeLottieSafe } from '../lottieSafety.js';
import { buildLowerThirdLottie, LOWER_THIRD_TEMPLATES } from '../lowerThirds.js';
import { buildCtaLottie, CTA_ANIMATIONS } from '../ctaLottie.js';

const code = 'alert(document.domain)';
const parse = (o) => JSON.parse(typeof o === 'string' ? o : JSON.stringify(o));

describe('makeLottieSafe', () => {
  it('removes an expression wherever lottie-web would evaluate one', () => {
    const d = makeLottieSafe(parse({
      layers: [{ ks: { p: { a: 0, k: [1, 2], x: code }, o: { a: 0, k: 100, x: [code] } }, t: { d: { k: [], x: code } }, ef: [{ ef: [{ v: { a: 0, k: 1, x: [[1, code]] } }] }] }],
      assets: [{ layers: [{ ks: { r: { k: 0, x: code } } }] }],
      slots: { a: { p: { k: 1, x: code } } },
      chars: [{ data: { shapes: [{ ks: { x: code } }] } }],
    }));
    expect(JSON.stringify(d)).not.toContain('alert');
    expect(d.layers[0].ks.p).toEqual({ a: 0, k: [1, 2] });   // the drawn value stays
  });

  it('removes keys that would put an expression on the prototype', () => {
    const d = makeLottieSafe(parse(`{"slots":{"a":{"p":{"k":1,"__proto__":{"x":"${code}"}}}}}`));
    expect(Object.assign({}, d.slots.a.p).x).toBeUndefined();
  });

  it('keeps every ordinary "x": easing curves and split positions', () => {
    const src = { layers: [{ ks: { p: { s: true, x: { a: 0, k: 10 }, y: { a: 0, k: 20 } }, s: { a: 1, k: [{ t: 0, s: [0], i: { x: [0.67, 1], y: [1, 1] }, o: { x: 0.33, y: 0 } }] } } }] };
    expect(makeLottieSafe(parse(src))).toEqual(src);
  });

  it('loads fonts only from the font hosts lottie-web supports, and never lets a name or address break out of the style', () => {
    const fonts = (f) => makeLottieSafe(parse({ fonts: { list: [{ fName: 'A', fFamily: 'Open Sans', ...f }] } })).fonts.list[0].fPath;
    expect(fonts({ fOrigin: 'g', fPath: 'https://fonts.googleapis.com/css?family=Open+Sans' })).toBe('https://fonts.googleapis.com/css?family=Open+Sans');
    expect(fonts({ origin: 1, fPath: 'http://fonts.googleapis.com/css?family=Lato' })).toBe('https://fonts.googleapis.com/css?family=Lato');
    expect(fonts({ fOrigin: 't', fPath: 'https://use.typekit.net/abc.css' })).toBe('https://use.typekit.net/abc.css');
    expect(fonts({ fOrigin: 'p', fPath: 'https://cdn.example/x.woff2' })).toBe('https://cdn.example/x.woff2');
    for (const bad of [
      { fOrigin: 'g', fPath: 'https://evil.example/all.css' }, { fOrigin: 't', fPath: 'https://use.typekit.net.evil.example/a.css' },
      { origin: 2, fPath: 'javascript:alert(1)' }, { fOrigin: 'g', fPath: 'data:text/css,*{display:none}' },
      { fOrigin: 'p', fPath: "https://a.example/x.woff');} body{display:none} a{b:url('" }, { fOrigin: 'p', fPath: ['https://a.example/x'] },
      { fOrigin: 'p', fPath: 'https://a.example/x.woff', fFamily: 'A;} body{display:none} @font-face{font-family:A' },
      { fOrigin: 'u', fPath: 'https://a.example/x.woff' },
      { fOrigin: 'g', origin: 3, fPath: 'https://fonts.googleapis.com/css?family=A', fFamily: 'A} body{display:none' },
    ]) expect(fonts(bad), JSON.stringify(bad)).toBeUndefined();
  });

  it('returns the same object, copes with one lottie-web already used, and passes non-objects through', () => {
    const d = { layers: [] }; d.layers.push({ parent: d });
    expect(makeLottieSafe(d)).toBe(d);
    expect(makeLottieSafe(null)).toBe(null);
  });

  it('leaves the animations this app builds itself untouched', () => {
    const own = [...LOWER_THIRD_TEMPLATES.map(([template]) => buildLowerThirdLottie({ template, name: 'A', title: 'B' })),
      ...CTA_ANIMATIONS.map(([animation]) => buildCtaLottie({ animation, buttonText: 'Go' }))].filter(Boolean);
    expect(own.length).toBeGreaterThan(5);
    for (const d of own) expect(makeLottieSafe(parse(d))).toEqual(parse(d));
  });
});

// lottie-web evaluates expressions, so nothing may hand it a file directly. New code uses addons/lottiePlayer.js or remotion/SafeLottie.jsx.
it('lottie-web and @remotion/lottie are only imported by the guarded modules', () => {
  const allowed = [
    'lib/editor/addons/lottiePlayer.js', 'lib/editor/remotion/SafeLottie.jsx',
    'lib/editor/remotion/codeLayer.jsx',                                                   // runs in the opaque-origin sandbox only
    'features/personalization/shared/personalization/preview/LottieLayer.tsx',             // draws only what validateLottieJson accepted
  ].map((f) => `src/${f}`);
  const root = join(import.meta.dirname, '../../../../..');
  const found = [];
  const walk = (dir) => {
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      if (['node_modules', '__tests__', '__fixtures__', 'dist'].includes(e.name)) continue;
      const p = join(dir, e.name);
      if (e.isDirectory()) walk(p);
      else if (/\.[cm]?[jt]sx?$/.test(e.name) && /(from\s*|import\s*\(?\s*|require\(\s*)['"](lottie-web|@remotion\/lottie)(\/[^'"]*)?['"]/.test(readFileSync(p, 'utf8'))) found.push(relative(root, p));
    }
  };
  for (const d of ['src', 'lib', 'components']) walk(join(root, d));
  expect(found.sort()).toEqual([...allowed].sort());
});
