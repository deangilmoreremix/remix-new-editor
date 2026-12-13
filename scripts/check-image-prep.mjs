#!/usr/bin/env node
// Runs the app's own photo-preparation code on real pixels in a real Chromium and checks what comes out: crop shape, resize, format
// conversion, compression, transparency, quality rating and exact / similar copy detection. Nothing is mocked and nothing leaves the page.
//
//   node scripts/check-image-prep.mjs            exit 1 if any check fails
//   node scripts/check-image-prep.mjs --write    also saves the measurements to docs/personalization/evidence/image-prep.json
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
// The modal lives under a different folder in each of the two repositories.
const pz = ['src/shared/personalization', 'src/features/personalization/shared/personalization'].map((p) => path.join(root, p)).find((p) => fs.existsSync(p));
const esbuild = require('esbuild');
const { chromium } = require('playwright');
const work = fs.mkdtempSync(path.join(os.tmpdir(), 'image-prep-'));

fs.writeFileSync(path.join(work, 'entry.ts'), `
import { analyzeImage, convertImage, compressImage, dataUrlBytes } from '${pz}/imagePrep'
import { cropToAspect } from '${pz}/imageFit'
import { normalizeImageDataUrl } from '${pz}/image-editor/normalizeImage'
import { verifyAlphaChannel } from '${pz}/alphaVerification'
import { fingerprintBlob } from '${pz}/imageFingerprint'
import { findSimilar, hammingDistance } from '${pz}/imageSimilarity'

// A busy picture (so it does not compress to nothing): a seeded pattern of coloured blocks plus a gradient.
function photo(w: number, h: number, seed: number): string {
  const c = document.createElement('canvas'); c.width = w; c.height = h
  const ctx = c.getContext('2d')!
  const g = ctx.createLinearGradient(0, 0, w, h); g.addColorStop(0, 'hsl(' + (seed * 47 % 360) + ',70%,45%)'); g.addColorStop(1, 'hsl(' + ((seed * 47 + 160) % 360) + ',70%,60%)')
  ctx.fillStyle = g; ctx.fillRect(0, 0, w, h)
  let s = seed * 9301 + 49297
  const rnd = () => { s = (s * 9301 + 49297) % 233280; return s / 233280 }
  for (let i = 0; i < 900; i++) { ctx.fillStyle = 'hsla(' + Math.floor(rnd() * 360) + ',80%,' + Math.floor(20 + rnd() * 60) + '%,0.55)'; ctx.fillRect(rnd() * w, rnd() * h, 6 + rnd() * (w / 12), 6 + rnd() * (h / 12)) }
  return c.toDataURL('image/png')
}
// A logo with real see-through pixels around a filled circle.
function logo(w: number, h: number): string {
  const c = document.createElement('canvas'); c.width = w; c.height = h
  const ctx = c.getContext('2d')!
  ctx.clearRect(0, 0, w, h); ctx.fillStyle = '#c0392b'; ctx.beginPath(); ctx.arc(w / 2, h / 2, Math.min(w, h) / 3, 0, Math.PI * 2); ctx.fill()
  return c.toDataURL('image/png')
}
const dims = (url: string) => new Promise<{ w: number; h: number }>((res, rej) => { const i = new Image(); i.onload = () => res({ w: i.naturalWidth, h: i.naturalHeight }); i.onerror = rej; i.src = url })
const pixel = async (url: string, x: number, y: number) => { const i = new Image(); await new Promise((r) => { i.onload = r; i.src = url }); const c = document.createElement('canvas'); c.width = i.naturalWidth; c.height = i.naturalHeight; const ctx = c.getContext('2d')!; ctx.drawImage(i, 0, 0); return Array.from(ctx.getImageData(x, y, 1, 1).data) }
const fp = async (url: string) => fingerprintBlob(await (await fetch(url)).blob())

;(window as any).run = async () => {
  const r: any = {}
  const big = photo(1600, 900, 3), tiny = photo(320, 240, 5), mark = logo(600, 300)
  r.analyzeBig = await analyzeImage(big); r.analyzeTiny = await analyzeImage(tiny); r.analyzeLogo = await analyzeImage(mark)
  const sq = await cropToAspect(big, '1:1'); r.cropSquare = await dims(sq)
  const tall = await cropToAspect(big, '9:16'); r.cropTall = await dims(tall)
  const logoCrop = await cropToAspect(mark, '1:1', { type: 'image/png' }); r.cropLogoAlpha = (await verifyAlphaChannel(logoCrop)).hasTransparentPixels
  r.resized = await dims(await normalizeImageDataUrl(big, 800))
  const svg = 'data:image/svg+xml;utf8,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="200" height="100"><rect width="200" height="100" fill="#2980b9"/></svg>')
  const svgPng = await normalizeImageDataUrl(svg); r.svgToPng = { mime: svgPng.slice(5, svgPng.indexOf(';')), ...(await dims(svgPng)) }
  const jpg = await convertImage(mark, 'image/jpeg', { quality: 0.9 }); r.logoToJpeg = { mime: jpg.slice(5, jpg.indexOf(';')), corner: await pixel(jpg, 2, 2), alpha: (await verifyAlphaChannel(jpg)).hasTransparentPixels }
  const webp = await convertImage(big, 'image/webp', { quality: 0.8 }); r.photoToWebp = { mime: webp.slice(5, webp.indexOf(';')), bytes: dataUrlBytes(webp), pngBytes: dataUrlBytes(big) }
  const budget = 90_000
  const small = await compressImage(big, { maxBytes: budget, maxSide: 1600 }); r.compressPhoto = { bytes: small.bytes, mime: small.mime, within: small.withinBudget, original: dataUrlBytes(big), w: small.width, h: small.height }
  const keep = await compressImage(mark, { maxBytes: 12_000 }); r.compressLogo = { bytes: keep.bytes, mime: keep.mime, alpha: (await verifyAlphaChannel(keep.dataUrl)).hasTransparentPixels, original: dataUrlBytes(mark) }
  const a = await fp(big), copy = await fp(big), shrunk = await fp(small.dataUrl), other = await fp(photo(1600, 900, 11))
  r.exactSame = a.sha256 === copy.sha256; r.shrunkDifferentFile = a.sha256 !== shrunk.sha256
  r.shrunkBits = hammingDistance(a.dhash, shrunk.dhash); r.otherBits = hammingDistance(a.dhash, other.dhash)
  const marks = findSimilar([{ id: 'big', fp: a }, { id: 'copy', fp: copy }, { id: 'shrunk', fp: shrunk }, { id: 'other', fp: other }])
  r.marks = Object.fromEntries([...marks].map(([k, v]) => [k, v.exact ? 'exact' : 'similar']))
  return r
}
`);
fs.writeFileSync(path.join(work, 'index.html'), '<!doctype html><html><body><script src="bundle.js"></script></body></html>');
await esbuild.build({
  entryPoints: [path.join(work, 'entry.ts')], bundle: true, outfile: path.join(work, 'bundle.js'), loader: { '.ts': 'ts', '.tsx': 'tsx' }, jsx: 'automatic',
  nodePaths: (process.env.NODE_PATH || '').split(path.delimiter).filter(Boolean),
  define: { 'process.env.NODE_ENV': '"production"' }, logLevel: 'error',
  plugins: [{
    name: 'stub-unresolvable', setup(b) {
      b.onResolve({ filter: /^[^./]/ }, (a) => {
        if (a.path.startsWith('/') || a.path.startsWith('node:')) return;
        try { require.resolve(a.path, { paths: [a.resolveDir, root] }); return; } catch { return { path: a.path, namespace: 'stub' }; }
      });
      b.onLoad({ filter: /.*/, namespace: 'stub' }, () => ({ contents: 'const p = new Proxy(function(){}, { get: (t,k)=> k==="__esModule"?false:p, apply: ()=>p }); module.exports = p;', loader: 'js' }));
    },
  }],
});

// A repository that pins another Playwright version may not find the browser that is installed; CHROMIUM_PATH points at it.
const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
const page = await browser.newPage();
const problems = [];
const network = [];
page.on('pageerror', (e) => problems.push(`page error: ${String(e).slice(0, 200)}`));
page.on('request', (r) => { if (!/^(file|data|blob):/.test(r.url())) network.push(r.url()); });
await page.goto('file://' + path.join(work, 'index.html'));
await page.waitForFunction(() => typeof globalThis.run === 'function');
const r = await page.evaluate(() => globalThis.run());
const version = browser.version();
await browser.close();
fs.rmSync(work, { recursive: true, force: true });

const ok = (cond, msg) => { console.log(`${cond ? 'PASS' : 'FAIL'}  ${msg}`); if (!cond) problems.push(msg); };
const near = (a, b, tol = 2) => Math.abs(a - b) <= tol;
ok(r.analyzeBig.width === 1600 && r.analyzeBig.height === 900 && r.analyzeBig.shape === 'landscape' && r.analyzeBig.tier === 'good' && !r.analyzeBig.hasTransparency, 'a 1600x900 photo reads as landscape, good for video, with no see-through pixels');
ok(r.analyzeTiny.tier === 'low', 'a 320x240 photo is rated low for video');
ok(r.analyzeLogo.hasTransparency && r.analyzeLogo.mime === 'image/png', 'a logo with real see-through pixels is detected as transparent');
ok(near(r.cropSquare.w, r.cropSquare.h), `cropping to 1:1 gives a square (${r.cropSquare.w}x${r.cropSquare.h})`);
ok(near(r.cropTall.w / r.cropTall.h, 9 / 16, 0.01), `cropping to 9:16 gives that shape (${r.cropTall.w}x${r.cropTall.h})`);
ok(r.cropLogoAlpha, 'a cropped logo keeps its see-through pixels');
ok(Math.max(r.resized.w, r.resized.h) === 800 && near(r.resized.w / r.resized.h, 1600 / 900, 0.01), `resizing to 800 keeps the shape (${r.resized.w}x${r.resized.h})`);
ok(r.svgToPng.mime === 'image/png' && r.svgToPng.w === 200 && r.svgToPng.h === 100, 'an SVG is converted to a PNG at its own size');
ok(r.logoToJpeg.mime === 'image/jpeg' && !r.logoToJpeg.alpha && r.logoToJpeg.corner[0] > 240 && r.logoToJpeg.corner[1] > 240 && r.logoToJpeg.corner[2] > 240, 'a logo converted to JPEG is flattened onto white, not black');
ok(r.photoToWebp.mime === 'image/webp' && r.photoToWebp.bytes < r.photoToWebp.pngBytes, `a photo converted to WebP is smaller than its PNG (${r.photoToWebp.bytes} < ${r.photoToWebp.pngBytes} bytes)`);
ok(r.compressPhoto.within && r.compressPhoto.bytes <= 90_000 && r.compressPhoto.bytes < r.compressPhoto.original / 4 && r.compressPhoto.mime === 'image/jpeg', `a photo is compressed under its size budget (${r.compressPhoto.original} -> ${r.compressPhoto.bytes} bytes)`);
ok(r.compressLogo.alpha && r.compressLogo.bytes <= r.compressLogo.original, `a compressed logo keeps its see-through pixels (${r.compressLogo.mime}, ${r.compressLogo.original} -> ${r.compressLogo.bytes} bytes)`);
ok(r.exactSame && r.shrunkDifferentFile, 'the same file has the same fingerprint; a re-encoded copy is a different file');
ok(r.shrunkBits <= 5 && r.otherBits > 5, `a shrunk copy is within 5 bits of the original (${r.shrunkBits}); a different picture is not (${r.otherBits})`);
ok(r.marks.copy === 'exact' && r.marks.shrunk === 'similar' && !('other' in r.marks) && !('big' in r.marks), `duplicates are marked exact / similar and the first and the different picture are left alone (${JSON.stringify(r.marks)})`);
ok(network.length === 0, `no network requests while preparing photos${network.length ? ': ' + network.slice(0, 3).join(', ') : ''}`);
if (process.argv.includes('--write')) {
  const dir = path.join(root, 'docs/personalization/evidence'); fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'image-prep.json'), JSON.stringify({ note: 'Measured by scripts/check-image-prep.mjs in headless Chromium, on pixels the script draws itself. A component check, not the live modal.', browser: version, measuredAt: new Date().toISOString(), results: r }, null, 2) + '\n');
  console.log('saved docs/personalization/evidence/image-prep.json');
}
console.log(problems.length ? `\n${problems.length} problem(s)` : '\nAll image preparation checks passed.');
process.exit(problems.length ? 1 : 0);
