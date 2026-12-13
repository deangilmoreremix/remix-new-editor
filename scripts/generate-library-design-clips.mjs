#!/usr/bin/env node
/* global window, fetch */
/**
 * Renders the Timeline Editor library's landing-page designs (src/data/libraryDesigns.json) over one sample clip, with the timeline's own
 * export engine (the same one that draws them in the editor), and writes:
 *   public/landing/library-clips/<id>.mp4 + .jpg   and   src/data/libraryClips.json  ({ id: { video, poster } })
 * then `node scripts/generate-library-designs.mjs` merges those into libraryDesigns.json. An item that fails keeps its library thumbnail.
 *
 *   node scripts/generate-library-design-clips.mjs [--only=id,id] [--skip=id,id] [--force] [--mode=overlay|standalone] [--compact] [--port=5220] [--base=<video file>] [--debug]
 *
 * Each item's `mode` (src/data/libraryTaxonomy.json) decides how it is drawn: `overlay` on the sample footage, `standalone` alone on a dark
 * backdrop. A clip rendered the other way is rendered again.
 *
 * `--compact` writes 480x270, 3 s clips (about 100 KB each) so hundreds of them stay light in git; the default is 960x540, 5 s.
 *
 * Needs Playwright (Chromium) and ffmpeg. It adds a temporary page to the repo root and deletes it again when done.
 */
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { rm, mkdtemp, writeFile } from 'node:fs/promises';
import { spawn, spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const flag = (n) => process.argv.find((a) => a.startsWith(`--${n}=`))?.split('=')[1];
const has = (n) => process.argv.includes(`--${n}`);

const PORT = Number(flag('port') || 5220);
const W = 960, H = 540, FPS = 30, SECONDS = 5; // what is rendered
const COMPACT = has('compact');
const OUT_W = COMPACT ? 480 : W, OUT_H = COMPACT ? 270 : H, OUT_SECONDS = COMPACT ? 3 : SECONDS, CRF = COMPACT ? 32 : 28, POSTER_AT = COMPACT ? 1.5 : 1.8;
const BASE_URL = 'https://bzxohkrxcwodllketcpz.supabase.co/storage/v1/object/public/demo-template-videos/clips/mmx25/created-with-minimax-h3-915217.webm';
const BASE_FILE = 'library-clips-base.mp4';
const PAGE = 'library-clips-harness.html';
const MODULE = 'library-clips-harness.js';
const OUT_DIR = join(ROOT, 'public/landing/library-clips');
const MANIFEST = join(ROOT, 'src/data/libraryClips.json');
const BRAND = { name: 'Han River Kitchen', offer: 'Seoul street food, made fresh' };

const items = JSON.parse(readFileSync(join(ROOT, 'src/data/libraryDesigns.json'), 'utf8'));
const only = flag('only')?.split(',');
const skip = new Set(flag('skip')?.split(',') ?? []); // ids that failed on an earlier run
const safe = (id) => id.replace(/[^a-zA-Z0-9_-]+/g, '-');

const harness = `
import { exportModel } from '/src/lib/editor/remotion/exportClient.js'
import { hyperframesItem, createHyperframesOverlay, hyperframesOverlayLayer } from '/src/cinegen/lib/hyperframes/overlay.ts'
import { loadMgTemplates, createMgOverlay, mgOverlayLayer } from '/src/cinegen/lib/occ/mg-templates.ts'
import { brandPropsFor } from '/src/features/personalization/shared/personalization/preview/libraryAnimations.ts'

const BRAND = ${JSON.stringify(BRAND)}
const FPS = ${FPS}, W = ${W}, H = ${H}, FRAMES = ${FPS * SECONDS}
const START = 0.4

window.renderItem = async (id, baseUrl, standalone) => {
  let layer
  if (id.startsWith('mg:')) {
    const tpl = (await loadMgTemplates('/occ-templates')).find((t) => t.id === id.slice(3))
    if (!tpl) throw new Error('motion-graphics template not found')
    if (tpl.usable === false) throw new Error('the code gate rejects this template: ' + tpl.why)
    const clip = createMgOverlay(tpl, START)
    clip.end = Math.min(START + tpl.durationInFrames / tpl.fps, ${SECONDS} - 0.1)
    const texts = (tpl.propSchema || []).filter((f) => f.type === 'text' || f.type === 'string')
    if (texts[0]) clip.props[texts[0].key] = BRAND.name
    if (texts[1]) clip.props[texts[1].key] = BRAND.offer
    layer = mgOverlayLayer(clip, FPS)
  } else {
    const item = hyperframesItem(id)
    if (!item) throw new Error('library item not found')
    const clip = createHyperframesOverlay(item, START)
    clip.end = Math.min(START + Math.max(1, item.duration), ${SECONDS} - 0.1)
    clip.props = { ...clip.props, ...brandPropsFor(item.editables, { businessName: BRAND.name, offer: BRAND.offer }) }
    layer = hyperframesOverlayLayer(clip, FPS)
  }
  const model = {
    fps: FPS, width: W, height: H, durationInFrames: FRAMES, durationInSeconds: FRAMES / FPS, background: standalone ? '#0b0b0b' : '#000000',
    // overlay: drawn ON the sample footage; standalone: the animation alone on a dark backdrop (it is made to fill the frame)
    layers: standalone ? [layer] : [{ id: 'base', kind: 'video', trackIndex: 0, from: 0, durationInFrames: FRAMES, effects: [], keyframes: null, src: baseUrl, volume: 0 }, layer],
    fonts: [],
  }
  const t0 = performance.now()
  const blob = await exportModel(model, { container: 'mp4', quality: '1080p' })
  const buf = new Uint8Array(await blob.arrayBuffer())
  let s = ''
  for (let i = 0; i < buf.length; i += 0x8000) s += String.fromCharCode(...buf.subarray(i, i + 0x8000))
  return { ms: Math.round(performance.now() - t0), b64: btoa(s) }
}
window.ready = true
`;

function ffmpeg(argv) {
  const r = spawnSync('ffmpeg', ['-v', 'error', '-y', ...argv], { encoding: 'utf8' });
  if (r.status !== 0) throw new Error(`ffmpeg failed: ${r.stderr}`);
}
/** Average PSNR of the clip against the plain base footage: ~infinity (>=60) means the animation never appeared. */
function psnrAgainstBase(clip, base) {
  const r = spawnSync('ffmpeg', ['-v', 'info', '-i', clip, '-i', base, '-lavfi', 'psnr', '-f', 'null', '-'], { encoding: 'utf8' });
  const m = /average:([\d.]+|inf)/.exec(r.stderr || '');
  return m ? (m[1] === 'inf' ? Infinity : Number(m[1])) : NaN;
}

async function main() {
  const { chromium } = require('playwright');
  mkdirSync(OUT_DIR, { recursive: true });
  const manifest = existsSync(MANIFEST) ? JSON.parse(readFileSync(MANIFEST, 'utf8')) : {};

  const dir = await mkdtemp(join(tmpdir(), 'lib-clip-base-'));
  const src = flag('base') || join(dir, 'base.webm');
  if (!flag('base')) {
    const res = await fetch(BASE_URL);
    if (!res.ok) throw new Error(`could not download the sample footage (${res.status}); pass --base=<video file>`);
    await writeFile(src, Buffer.from(await res.arrayBuffer()));
  }
  const basePath = join(ROOT, 'public', BASE_FILE);
  ffmpeg(['-i', src, '-t', String(SECONDS), '-vf', `scale=${W}:${H}:force_original_aspect_ratio=increase,crop=${W}:${H},fps=${FPS}`, '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '18', '-an', basePath]);

  await writeFile(join(ROOT, PAGE), `<!doctype html><html><head><meta charset="utf-8"><title>library clips</title></head><body><script type="module" src="/${MODULE}"></script></body></html>`);
  await writeFile(join(ROOT, MODULE), harness);

  const vite = spawn('npx', ['vite', '--port', String(PORT), '--strictPort'], { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'], detached: true });
  await new Promise((ok, fail) => {
    const t = setTimeout(() => { try { process.kill(-vite.pid); } catch { /* gone */ } fail(new Error('vite did not start')); }, 240000);
    const on = (d) => { if (/Local:/.test(String(d))) { clearTimeout(t); ok(); } };
    vite.stdout.on('data', on); vite.stderr.on('data', on);
  });
  const CHROME = '/opt/pw-browsers/chromium'; // the pre-installed browser, when this checkout's Playwright wants another build
  const browser = await chromium.launch({ ...(existsSync(CHROME) ? { executablePath: CHROME } : {}), args: ['--no-sandbox', '--enable-features=WebCodecs', '--autoplay-policy=no-user-gesture-required'] });
  const page = await browser.newPage();
  if (has('debug')) page.on('console', (m) => console.log('[page]', m.text().slice(0, 300)));
  page.on('pageerror', (e) => console.log('[pageerror]', String(e).slice(0, 300)));

  const failed = [];
  const suspicious = [];
  try {
    await page.goto(`http://localhost:${PORT}/${PAGE}`, { waitUntil: 'load', timeout: 120000 });
    await page.waitForFunction('window.ready === true', null, { timeout: 180000 });
    // a clip is current when it was rendered the way the item's mode says (older entries have no mode: they were rendered over the footage)
    const current = (i) => manifest[i.id] && (manifest[i.id].mode ?? 'overlay') === (i.mode ?? 'overlay');
    const MODE = flag('mode'); // --mode=overlay renders only the items made to sit over a video
    const todo = items.filter((i) => (!only || only.includes(i.id)) && !skip.has(i.id) && (!MODE || (i.mode ?? 'overlay') === MODE) && (has('force') || !current(i)));
    console.log(`${todo.length} to render (${items.length} listed)`);
    // Vite can reload the page mid-run (late dependency optimisation): open it again, a few times, before giving up.
    const reopen = async () => {
      for (let n = 0; n < 4; n += 1) {
        try {
          await page.goto(`http://localhost:${PORT}/${PAGE}`, { waitUntil: 'load', timeout: 90000 });
          await page.waitForFunction('window.ready === true', null, { timeout: 120000 });
          return true;
        } catch { await new Promise((r) => setTimeout(r, 5000)); }
      }
      return false;
    };
    const reloaded = /Execution context was destroyed|Target page, context or browser has been closed.*navigation|navigation/;
    const attempts = new Map();
    for (let idx = 0; idx < todo.length; idx += 1) {
      const item = todo[idx];
      const file = safe(item.id);
      const started = Date.now();
      try {
        const res = await Promise.race([
          page.evaluate(([id, url, standalone]) => window.renderItem(id, url, standalone), [item.id, `/${BASE_FILE}`, item.mode === 'standalone']),
          new Promise((_, rej) => setTimeout(() => rej(new Error('timed out after 120 s')), 120000)),
        ]);
        const raw = join(dir, `${file}.raw.mp4`);
        await writeFile(raw, Buffer.from(res.b64, 'base64'));
        const mp4 = join(OUT_DIR, `${file}.mp4`);
        const jpg = join(OUT_DIR, `${file}.jpg`);
        ffmpeg(['-i', raw, '-t', String(OUT_SECONDS), '-vf', `scale=${OUT_W}:${OUT_H}`, '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', String(CRF), '-preset', 'slow', '-movflags', '+faststart', '-an', mp4]);
        ffmpeg(['-ss', String(POSTER_AT), '-i', mp4, '-frames:v', '1', '-q:v', '4', jpg]);
        const psnr = item.mode === 'standalone' ? 0 : COMPACT ? psnrAgainstBase(raw, basePath) : psnrAgainstBase(mp4, basePath);
        manifest[item.id] = { video: `/landing/library-clips/${file}.mp4`, poster: `/landing/library-clips/${file}.jpg`, mode: item.mode ?? 'overlay' };
        if (!(psnr < 55)) { suspicious.push(`${item.id} (psnr ${psnr})`); }
        console.log(`ok   ${item.id}  render ${(res.ms / 1000).toFixed(1)}s  total ${((Date.now() - started) / 1000).toFixed(1)}s  psnr ${Number.isFinite(psnr) ? psnr.toFixed(1) : psnr}`);
      } catch (e) {
        // a page reload is not the item's fault: reopen the page and try the same item again (twice at most)
        if (reloaded.test(String(e.message)) && (attempts.get(item.id) ?? 0) < 2) {
          attempts.set(item.id, (attempts.get(item.id) ?? 0) + 1);
          console.log(`retry ${item.id}  the page reloaded`);
          if (await reopen()) { idx -= 1; continue; }
        }
        failed.push(`${item.id}: ${String(e.message || e).slice(0, 160)}`);
        console.log(`FAIL ${item.id}  ${String(e.message || e).slice(0, 160)}`);
        if (/has been closed/.test(String(e.message)) && !reloaded.test(String(e.message))) { console.log('the browser closed; stopping'); break; }
        // A render that hangs leaves the page's export engine busy, which would stall every item after it: start the page afresh.
        if (!(await reopen())) { console.log('page would not reload; stopping'); break; }
      }
      writeFileSync(MANIFEST, `${JSON.stringify(manifest, null, 2)}\n`);
    }
  } finally {
    await browser.close();
    try { process.kill(-vite.pid); } catch { /* already stopped */ }
    await rm(join(ROOT, 'public', BASE_FILE), { force: true });
    await rm(join(ROOT, PAGE), { force: true });
    await rm(join(ROOT, MODULE), { force: true });
    await rm(dir, { recursive: true, force: true });
  }
  console.log(`\ndone. ${Object.keys(manifest).length} clips in the manifest; ${failed.length} failed; ${suspicious.length} look unchanged from the plain footage`);
  failed.forEach((f) => console.log('  failed:', f));
  suspicious.forEach((f) => console.log('  check :', f));
}

main().then(() => process.exit(0), (e) => { console.error(e); process.exit(1); });
