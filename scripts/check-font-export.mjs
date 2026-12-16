#!/usr/bin/env node
// Draws one headline through the app's own brand-font code in a real Chromium, ENCODES it to a real WebM video file with the browser's
// own video encoder, decodes a frame back with ffmpeg and checks the font survived the encode: the brand font's weight and italic
// change the decoded frame, the text keeps the width the font gives it, and a weight or italic the font does not ship is not faked.
//
// What this is: canvas -> WebM (MediaRecorder) -> ffmpeg frame. What it is not: the full personalization composition or the app's
// export button. It proves the font-to-video path, not every layer of the real export.
//
//   node scripts/check-font-export.mjs            exit 1 if any check fails
//
// Needs `esbuild` and `playwright` (both are already dependencies). A module that cannot be resolved is stubbed, which is only ever
// the case in a stripped-down checkout; the font code itself is never stubbed.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
// The modal lives in a different folder in each of the two repositories.
const pz = ['src/shared/personalization', 'src/features/personalization/shared/personalization'].map((d) => path.join(root, d)).find((d) => fs.existsSync(d));
if (!pz) { console.error('Cannot find the personalization folder'); process.exit(2); }
const esbuild = require('esbuild');
const { chromium } = require('playwright');


import { execFileSync } from 'node:child_process';
const FONTS = [['Poppins', 700, 'italic'], ['Poppins', 400, 'normal'], ['Oswald', 700, 'normal'], ['Anton', 700, 'normal'], ['Anton', 400, 'normal']];
const W = 1100, H = 110;
const work = fs.mkdtempSync(path.join(os.tmpdir(), 'font-export-'));
fs.writeFileSync(path.join(work, 'entry.ts'), `
import { loadBrandFont, brandFontId, brandFontStack } from '${pz}/templates/brandFont'
import { snapTypography } from '${pz}/templates/fontFaces'
const TEXT = 'Brand Headline Wgq 0123'
;(window as any).record = async (name: string, weight: number, style: string) => {
  const id = brandFontId(name)
  const snap = snapTypography(name, weight, style as any)!
  await loadBrandFont(id, { weights: [400, 700], italic: true })
  const c = document.createElement('canvas'); c.width = ${W}; c.height = ${H}
  const ctx = c.getContext('2d')!
  const draw = () => {
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height)
    ctx.fillStyle = '#000'; ctx.textBaseline = 'middle'
    ctx.font = (snap.style === 'italic' ? 'italic ' : '') + snap.weight + ' 64px ' + brandFontStack(id, 'sans-serif')
    ctx.fillText(TEXT, 20, 55)
  }
  draw()
  const textWidth = ctx.measureText(TEXT).width
  const stream = c.captureStream(30)
  const rec = new MediaRecorder(stream, { mimeType: 'video/webm;codecs=vp8', videoBitsPerSecond: 8_000_000 })
  const chunks: Blob[] = []
  rec.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data) }
  const done = new Promise<void>((r) => { rec.onstop = () => r() })
  const timer = setInterval(draw, 33)
  rec.start()
  await new Promise((r) => setTimeout(r, 1400))
  rec.stop(); clearInterval(timer); await done
  const buf = new Uint8Array(await new Blob(chunks, { type: 'video/webm' }).arrayBuffer())
  let bin = ''; for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode(...buf.subarray(i, i + 0x8000))
  return { snap, textWidth, webm: btoa(bin) }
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

// Use the bundled browser; where the installed Playwright expects a different build, fall back to a Chromium already on the machine.
const browser = await chromium.launch().catch(async (err) => {
  const exe = process.env.CHROMIUM_PATH || ['/opt/pw-browsers/chromium', '/usr/bin/chromium', '/usr/bin/chromium-browser', '/usr/bin/google-chrome'].find((p) => fs.existsSync(p));
  if (!exe) throw err;
  return chromium.launch({ executablePath: exe, args: ['--no-sandbox'] });
});
const page = await browser.newPage({ viewport: { width: 1200, height: 400 } });
const problems = [];
page.on('pageerror', (e) => problems.push(`page error: ${String(e).slice(0, 200)}`));
await page.goto('file://' + path.join(work, 'index.html'));
await page.waitForFunction(() => typeof globalThis.record === 'function');
const ok = (cond, msg) => { console.log(`${cond ? 'PASS' : 'FAIL'}  ${msg}`); if (!cond) problems.push(msg); };

const frames = {};
for (const [name, weight, style] of FONTS) {
  const key = `${name} ${weight} ${style}`;
  const r = await page.evaluate(([n, w, s]) => globalThis.record(n, w, s), [name, weight, style]);
  const file = path.join(work, key.replace(/\W+/g, '_') + '.webm');
  fs.writeFileSync(file, Buffer.from(r.webm, 'base64'));
  const probe = JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=codec_name,width,height', '-of', 'json', file]).toString()).streams[0];
  const raw = execFileSync('ffmpeg', ['-v', 'error', '-i', file, '-vf', 'select=eq(n\\,10),format=gray', '-frames:v', '1', '-f', 'rawvideo', '-'], { maxBuffer: 1 << 26 });
  frames[key] = { probe, raw, snap: r.snap, textWidth: r.textWidth, bytes: fs.statSync(file).size };
  ok(probe && probe.width === W && probe.height === H && raw.length === W * H, `${key}: a real ${probe?.codec_name} video file (${W}x${H}, ${frames[key].bytes} bytes) was written and a frame decoded`);
}
await browser.close();
fs.rmSync(work, { recursive: true, force: true });

const ink = (raw) => { let min = W, max = -1; for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (raw[y * W + x] < 110) { if (x < min) min = x; if (x > max) max = x; } return max < 0 ? 0 : max - min + 1; };
const diff = (a, b) => { let d = 0; for (let i = 0; i < a.length; i++) d += Math.abs(a[i] - b[i]); return d / a.length; };
const k = (n, w, s) => frames[`${n} ${w} ${s}`];

for (const key of Object.keys(frames)) {
  const f = frames[key];
  const inkW = ink(f.raw), want = f.textWidth;
  ok(inkW > 0 && Math.abs(inkW - want) / want < 0.06, `${key}: the text in the decoded frame is ${inkW}px wide, the font's own width is ${Math.round(want)}px (within 6%)`);
}
ok(diff(k('Poppins', 700, 'italic').raw, k('Poppins', 400, 'normal').raw) > 3, 'Poppins: bold italic and regular decode to clearly different frames');
ok(k('Poppins', 700, 'italic').snap.style === 'italic' && k('Poppins', 700, 'italic').snap.weight === 700, 'Poppins: the site\'s bold italic was applied as asked (the font ships both)');
ok(k('Oswald', 700, 'normal').snap.weight === 700, 'Oswald: bold applied as asked');
ok(diff(k('Anton', 700, 'normal').raw, k('Anton', 400, 'normal').raw) < 0.5 && k('Anton', 700, 'normal').snap.weightAdjusted, 'Anton: a one-weight font asked for bold decodes identical to its regular (no fake bold made by the browser)');
console.log(problems.length ? `\n${problems.length} problem(s)` : '\nAll font export checks passed.');
process.exit(problems.length ? 1 : 0);
