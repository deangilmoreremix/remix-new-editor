#!/usr/bin/env node
/* global window, fetch */
/**
 * Clips + posters for the "Made free in your browser" landing galleries (src/components/landing/sections/FreeStylesSection.jsx):
 * each Personalization design drawn over one sample clip, so the designs can be compared like for like.
 *
 *   node scripts/generate-landing-design-clips.mjs [--mode=styles] [--only=lib-lt-clean-bar,typewriter] [--group=lower-third] [--force] [--port=5199] [--dry]
 *
 * Output: public/landing/design-clips/<design id>.mp4 + .jpg (960x540, 5 s, h264) and src/data/designClips.json (the gallery data);
 * with --mode=styles: public/landing/style-clips and src/data/styleClips.json.
 *
 * How: a temporary Vite page mounts the same PersonalizationComposition the modal uses inside a Remotion Player, in headless Chromium.
 * The script seeks the Player frame by frame, screenshots the stage and encodes the frames with ffmpeg (the in-browser video encoder is
 * not relied on here). A clip is dropped, and reported, when its frames are all one tone or never changed. Needs Playwright and ffmpeg
 * (both preinstalled in the cloud sessions). The temporary Vite page is created in the repo root and removed at the end.
 */
import { spawn, spawnSync } from 'node:child_process';
import { mkdir, writeFile, rm, readFile, access, mkdtemp, readdir } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(fileURLToPath(import.meta.url), '../..');
const args = process.argv.slice(2);
const flag = (n, d = '') => (args.find((a) => a.startsWith(`--${n}=`)) || '').split('=').slice(1).join('=') || d;
// --mode=designs (default): every registry design.  --mode=styles: colour looks, photo styles, layouts and video shapes.
const MODE = flag('mode', 'designs');
const DIR = MODE === 'styles' ? 'style-clips' : 'design-clips';
const OUT = join(ROOT, 'public/landing', DIR);
const DATA = join(ROOT, MODE === 'styles' ? 'src/data/styleClips.json' : 'src/data/designClips.json');
const FORCE = args.includes('--force');
const DRY = args.includes('--dry');
const ONLY = flag('only') ? flag('only').split(',') : null;
const GROUP = flag('group') || null;
const PORT = Number(flag('port', '5199'));
// The footage every existing landing clip is drawn over: the "Wok Street Food Close-Up" template video (also used by the Han River Kitchen reel).
const BASE_URL = 'https://bzxohkrxcwodllketcpz.supabase.co/storage/v1/object/public/demo-template-videos/clips/mmx25/created-with-minimax-h3-915217.webm';
const BASE_FILE = 'design-clips-base.mp4'; // temporary, in public/ while the script runs
const SAMPLE = `/${BASE_FILE}`;
const PHOTO_FILE = 'design-clips-photo.jpg'; // a frame of the footage, used as the sample product photo
const PHOTO = `/${PHOTO_FILE}`;
const W = 960;
const H = 540;
const FPS = 30;
const SECONDS = 5;

const HTML = `<!doctype html><html><head><meta charset="utf-8"><title>clips</title></head><body style="margin:0;background:#000"><div id="stage" style="width:${W}px;height:${H}px;position:relative;overflow:hidden"></div><script type="module" src="/design-clips-harness.js"></script></body></html>`;
const JS = `
import React from 'react';
import { createRoot } from 'react-dom/client';
import { Player } from '@remotion/player';
import { PersonalizationComposition } from './src/features/personalization/shared/personalization/preview/PersonalizationComposition.tsx';
import { createDefaultPreviewSettings } from './src/features/personalization/shared/personalization/preview/presets.ts';
import { addDesignTemplate, applyLayoutPreset, PREVIEW_LAYOUTS, getCompositionDimensions } from './src/features/personalization/shared/personalization/preview/presets.ts';
import { LOOK_PRESETS, applyLookPreset } from './src/features/personalization/shared/personalization/preview/effects.ts';
import { IMAGE_PRESETS, presetStyle } from './src/features/personalization/shared/personalization/preview/imagePresets.ts';
import { listRemotionDesignTemplates } from './src/features/personalization/shared/personalization/templates/index.ts';

const BRAND = { businessName: 'Han River Kitchen', headline: 'Seoul street food, made fresh', offer: '20% off this week', cta: 'Order now', phone: '555-0134', website: 'hanriverkitchen.com', logoUrl: null, productUrl: null, serviceUrl: null };
window.designs = () => listRemotionDesignTemplates().map((t) => ({ id: t.id, name: t.name, category: t.category, description: t.description || '', supported: true }));

window.styles = () => [
  ...LOOK_PRESETS.map((l) => ({ kind: 'looks', id: 'look-' + l.id, key: l.id, name: l.label, description: '' })),
  ...Object.values(IMAGE_PRESETS).map((p) => ({ kind: 'photo', id: 'photo-' + p.id, key: p.id, name: p.label, description: p.description || '' })),
  ...PREVIEW_LAYOUTS.map((l) => ({ kind: 'layout', id: 'layout-' + l.id, key: l.id, name: l.name, description: l.description })),
  ...['16:9', '9:16', '1:1', '4:5'].map((r) => ({ kind: 'shape', id: 'shape-' + r.replace(':', 'x'), key: r, name: r, description: '' })),
];

let root = null;
let player = null;
window.setup = async (id) => {
  root?.unmount();
  const host = document.getElementById('stage'); host.replaceChildren();
  // The real 1920x1080 composition, no end card, only the design on the video; the Player scales it to the clip size.
  const base = createDefaultPreviewSettings({ aspectRatio: '16:9', fps: ${FPS}, showEndCard: false, layers: [], durationInFrames: ${FPS * SECONDS} });
  const settings = addDesignTemplate(base, id, { ...BRAND });
  const props = { videoUrl: '${SAMPLE}', posterUrl: null, isImageSource: false, settings, brand: BRAND, audioUrl: null };
  const ref = React.createRef();
  root = createRoot(host);
  root.render(React.createElement(Player, { ref, component: PersonalizationComposition, inputProps: props, durationInFrames: ${FPS * SECONDS}, compositionWidth: settings.width, compositionHeight: settings.height, fps: ${FPS}, controls: false, acknowledgeRemotionLicense: true, initiallyMuted: true, style: { width: ${W}, height: ${H} } }));
  for (let i = 0; i < 100 && !ref.current; i++) await new Promise((r) => setTimeout(r, 50));
  player = ref.current;
  window.lastLayers = settings.layers.map((l) => ({ id: l.id, kind: l.kind, designId: l.designId, startFrame: l.startFrame, endFrame: l.endFrame, visible: l.visible, x: l.x, y: l.y, box: l.box }));
  return !!player;
};
const raf = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
window.setupStyle = async (spec) => {
  root?.unmount();
  const host = document.getElementById('stage'); host.replaceChildren();
  const ratio = spec.kind === 'shape' ? spec.key : '16:9';
  let settings = createDefaultPreviewSettings({ aspectRatio: ratio, fps: ${FPS}, showEndCard: false, layers: [], durationInFrames: ${FPS * SECONDS} });
  const ctx = { ...BRAND, productUrl: '${PHOTO}', serviceUrl: '${PHOTO}' };
  const layoutId = spec.kind === 'layout' ? spec.key : spec.kind === 'photo' ? 'product-showcase' : 'business-introduction';
  settings = applyLayoutPreset(settings, layoutId, ctx);
  if (spec.kind === 'looks') settings = { ...settings, look: applyLookPreset(spec.key) };
  if (spec.kind === 'photo') settings = { ...settings, layers: settings.layers.map((l) => (l.kind === 'productImage' ? { ...l, imageUrl: '${PHOTO}', imageStyle: presetStyle(spec.key, '16:9', false), ...(spec.key === 'multi-image-collage' ? { imageUrls: ['${PHOTO}', '${PHOTO}', '${PHOTO}'] } : {}) } : l)) };
  const props = { videoUrl: '${SAMPLE}', posterUrl: null, isImageSource: false, settings, brand: { ...BRAND, productUrl: '${PHOTO}', serviceUrl: '${PHOTO}' }, audioUrl: null };
  // Fit the shape into the 16:9 clip: a tall or square video sits centred on black.
  const fit = Math.min(${W} / settings.width, ${H} / settings.height);
  const boxW = Math.round(settings.width * fit); const boxH = Math.round(settings.height * fit);
  host.style.display = 'flex'; host.style.alignItems = 'center'; host.style.justifyContent = 'center'; host.style.background = '#000';
  const ref = React.createRef();
  root = createRoot(host);
  root.render(React.createElement(Player, { ref, component: PersonalizationComposition, inputProps: props, durationInFrames: ${FPS * SECONDS}, compositionWidth: settings.width, compositionHeight: settings.height, fps: ${FPS}, controls: false, acknowledgeRemotionLicense: true, initiallyMuted: true, style: { width: boxW, height: boxH } }));
  for (let i = 0; i < 100 && !ref.current; i++) await new Promise((r) => setTimeout(r, 50));
  player = ref.current;
  return !!player;
};
window.seek = async (f) => {
  player.seekTo(f);
  await raf();
  for (let i = 0; i < 60; i++) {
    const vids = [...document.querySelectorAll('video')];
    if (vids.every((v) => !v.seeking && v.readyState >= 2)) break;
    await new Promise((r) => setTimeout(r, 25));
  }
  await raf();
};
window.ready = true;
`;

async function prepareBase() {
  const dir = await mkdtemp(join(tmpdir(), 'clip-base-'));
  const src = flag('base') || join(dir, 'base.webm');
  if (!flag('base')) {
    const res = await fetch(BASE_URL);
    if (!res.ok) throw new Error(`could not download the sample footage (${res.status}); pass --base=<video file>`);
    await writeFile(src, Buffer.from(await res.arrayBuffer()));
  }
  ffmpeg(['-i', src, '-t', String(SECONDS), '-vf', `scale=${W}:${H}:force_original_aspect_ratio=increase,crop=${W}:${H},fps=${FPS}`, '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '18', '-an', join(ROOT, 'public', BASE_FILE)]);
  ffmpeg(['-ss', '3.5', '-i', join(ROOT, 'public', BASE_FILE), '-frames:v', '1', '-q:v', '3', join(ROOT, 'public', PHOTO_FILE)]);
  await rm(dir, { recursive: true, force: true });
}

const exists = async (p) => { try { await access(p); return true; } catch { return false; } };

async function startVite() {
  const proc = spawn('npx', ['vite', '--port', String(PORT), '--strictPort'], { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'], detached: true });
  await new Promise((ok, fail) => {
    const t = setTimeout(() => fail(new Error('Vite did not start')), 90000);
    const on = (d) => { if (/Local:/.test(String(d))) { clearTimeout(t); ok(); } };
    proc.stdout.on('data', on); proc.stderr.on('data', on);
    proc.on('exit', () => fail(new Error('Vite exited')));
  });
  return proc;
}

function ffmpeg(argv) {
  const r = spawnSync('ffmpeg', ['-v', 'error', '-y', ...argv], { encoding: 'utf8' });
  if (r.status !== 0) throw new Error(`ffmpeg failed: ${r.stderr}`);
}

/** True when the frames are not all the same picture (a design that never rendered leaves the first frame untouched). */
async function framesDiffer(a, b) {
  const [x, y] = await Promise.all([readFile(a), readFile(b)]);
  return Buffer.compare(x, y) !== 0;
}

async function main() {
  const { chromium } = await import('playwright');
  await mkdir(OUT, { recursive: true });
  await prepareBase();
  await writeFile(join(ROOT, 'design-clips-harness.html'), HTML);
  await writeFile(join(ROOT, 'design-clips-harness.js'), JS);
  let vite = null; let browser = null;
  const dropped = [];
  const done = [];
  try {
    vite = await startVite();
    const exe = process.env.CHROMIUM_PATH || ((await exists('/opt/pw-browsers/chromium')) ? '/opt/pw-browsers/chromium' : undefined);
    browser = await chromium.launch(exe ? { executablePath: exe, args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required'] } : { args: ['--autoplay-policy=no-user-gesture-required'] });
    const page = await (await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 1 })).newPage();
    page.on('pageerror', (e) => console.log('[pageerror]', String(e).slice(0, 200)));
    const open = async () => {
      await page.goto(`http://127.0.0.1:${PORT}/design-clips-harness.html`, { waitUntil: 'load', timeout: 90000 }).catch(() => {});
      await page.waitForFunction(() => window.ready, null, { timeout: 120000 });
    };
    await open();
    let list = MODE === 'styles' ? await page.evaluate(() => window.styles()) : await page.evaluate(() => window.designs());
    // scenes and transitions already have clips in public/landing/design-looks
    if (MODE !== 'styles') list = list.filter((d) => d.category !== 'full-scene' && d.category !== 'transition');
    if (ONLY) list = list.filter((d) => ONLY.includes(d.id));
    if (GROUP) list = list.filter((d) => (d.category || d.kind) === GROUP);
    console.log(`${list.length} designs to render${DRY ? ' (dry run)' : ''}`);
    if (DRY) { console.log(list.map((d) => `${d.category || d.kind}\t${d.id}`).join('\n')); return; }

    for (const d of list) {
      const mp4 = join(OUT, `${d.id}.mp4`);
      const jpg = join(OUT, `${d.id}.jpg`);
      if (!FORCE && (await exists(mp4)) && (await exists(jpg))) { done.push(d); continue; }
      const tmp = await mkdtemp(join(tmpdir(), 'clip-'));
      try {
        const started = MODE === 'styles' ? await page.evaluate((spec) => window.setupStyle(spec), d) : await page.evaluate((id) => window.setup(id), d.id);
        if (!started) throw new Error('player did not start');
        if (args.includes('--debug') && MODE !== 'styles') console.log(JSON.stringify(await page.evaluate(() => window.lastLayers)));
        const total = FPS * SECONDS;
        for (let f = 0; f < total; f++) {
          await page.evaluate((n) => window.seek(n), f);
          await page.locator('#stage').screenshot({ path: join(tmp, `f${String(f).padStart(4, '0')}.png`) });
        }
        const first = join(tmp, 'f0000.png');
        const mid = join(tmp, `f${String(Math.round(FPS * 2.5)).padStart(4, '0')}.png`);
        const last = join(tmp, `f${String(total - 1).padStart(4, '0')}.png`);
        if (!(await framesDiffer(first, mid)) && !(await framesDiffer(mid, last))) throw new Error('frames never changed');
        ffmpeg(['-framerate', String(FPS), '-i', join(tmp, 'f%04d.png'), '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '28', '-preset', 'slow', '-movflags', '+faststart', '-an', mp4]);
        // poster: a frame once the design has animated in
        ffmpeg(['-i', join(tmp, `f${String(Math.round(FPS * 1.8)).padStart(4, '0')}.png`), '-q:v', '4', jpg]);
        done.push(d);
        console.log(`ok   ${d.category || d.kind}\t${d.id}`);
      } catch (e) {
        dropped.push(`${d.id}: ${e.message}`);
        console.log(`DROP ${d.id}: ${e.message}`);
      } finally {
        await rm(tmp, { recursive: true, force: true });
      }
    }
  } finally {
    if (browser) await browser.close();
    if (vite) { try { process.kill(-vite.pid); } catch { /* already gone */ } }
    await rm(join(ROOT, 'design-clips-harness.html'), { force: true });
    await rm(join(ROOT, 'design-clips-harness.js'), { force: true });
    await rm(join(ROOT, 'public', BASE_FILE), { force: true });
    await rm(join(ROOT, 'public', PHOTO_FILE), { force: true });
  }

  // Gallery data = every clip on disk that has a registry design behind it (so a partial --only run never drops earlier clips).
  const files = new Set(await readdir(OUT));
  let prior = [];
  try { prior = JSON.parse(await readFile(DATA, 'utf8')); } catch { /* first run */ }
  const byId = new Map(prior.map((e) => [e.id, e]));
  for (const d of done) {
    if (!files.has(`${d.id}.mp4`) || !files.has(`${d.id}.jpg`)) continue;
    const meta = MODE === 'styles' ? { group: d.kind } : { category: d.category };
    byId.set(d.id, { id: d.id, ...meta, name: d.name, description: d.description, video: `/landing/${DIR}/${d.id}.mp4`, poster: `/landing/${DIR}/${d.id}.jpg` });
  }
  await writeFile(DATA, `${JSON.stringify([...byId.values()], null, 2)}\n`);
  console.log(`\n${done.length} clips ready, ${dropped.length} dropped`);
  for (const m of dropped) console.log(`  dropped ${m}`);
}

main().catch((e) => { console.error(e); process.exit(1); });
