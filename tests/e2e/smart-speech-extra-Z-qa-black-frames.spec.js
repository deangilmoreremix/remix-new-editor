// tests/e2e/smart-speech-extra-Z-qa-black-frames.spec.js
//
// QA-018 "No black frames", real file, real decode: the Personalization Modal renders an MP4/WebM; the Export quality check (step 4) decodes the start, middle and end frames of the
// FILE that was just made and reports "No black frames". The sandbox browser cannot decode H.264, so the browser's H.264/AAC encoders are reported unsupported and the export is
// VP9 + Opus, which this Chromium decodes (the frames are really read). Two renders:
//   good  - a picture that moves, layers shown        -> the check passes; ffmpeg confirms the frames are bright
//   black - a black source video, every layer hidden  -> the check FAILS ("Every sampled frame ... is black"); ffmpeg confirms every frame is black
//   APP=http://127.0.0.1:3471 node scripts/speech-live/run-locked.mjs feat2 npx playwright test -c playwright.smart-speech.config.js tests/e2e/smart-speech-extra-Z-qa-black-frames.spec.js
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { newAppContext, watchNetwork, watchPage, warmDevServer, openPersonalizationModal, goToStep3, renderFromStep3, probeFile, expectNoPaid } from './smart-speech-helpers.js';

const APP = process.env.APP || 'http://127.0.0.1:3471';
const OUT = process.env.SS_OUT || path.join(process.cwd(), 'test-results/feat2-black');
const EV = path.join(process.cwd(), 'docs/evidence/smart-speech/feat2');
test.setTimeout(40 * 60 * 1000);

const mkSource = (name, lavfi) => { fs.mkdirSync(OUT, { recursive: true }); const f = path.join(OUT, name); execFileSync('ffmpeg', ['-y', '-v', 'error', '-f', 'lavfi', '-i', lavfi, '-an', '-c:v', 'libvpx', '-b:v', '800k', f]); return f; };
/** Mean luma (0-255) of the frame at t seconds of a file, by ffmpeg. */
const luma = (file, t) => { const out = execFileSync('sh', ['-c', `ffmpeg -hide_banner -v error -ss ${t} -i "${file}" -frames:v 1 -vf signalstats,metadata=print:key=lavfi.signalstats.YAVG:file=- -f null - 2>&1`], { encoding: 'utf8' }); return Number(/YAVG=([\d.]+)/.exec(out)?.[1]); };

async function runCase(browser, kind, source, hideLayers) {
  const log = []; const note = (k, v) => { log.push({ t: new Date().toISOString(), k, v }); console.log(`[qa-black:${kind}]`, k, typeof v === 'string' ? v : JSON.stringify(v)?.slice(0, 500) ?? ''); };
  const ctx = await newAppContext(browser);
  await ctx.addInitScript(() => { // H.264 / AAC encoders reported unsupported: the export is VP9 + Opus, which this Chromium decodes
    const wrap = (Cls, bad) => { if (!Cls || !Cls.isConfigSupported) return; const orig = Cls.isConfigSupported.bind(Cls); Cls.isConfigSupported = async (cfg) => (bad.test(String(cfg?.codec)) ? { supported: false, config: cfg } : orig(cfg)); };
    wrap(window.VideoEncoder, /^(avc1|avc3|hvc1|hev1)/i); wrap(window.AudioEncoder, /^mp4a/i);
  });
  await warmDevServer(ctx, APP);
  const net = watchNetwork(ctx); const page = await ctx.newPage(); watchPage(page, () => {});
  page.on('dialog', (d) => { d.accept().catch(() => {}); });
  const root = await openPersonalizationModal(page, APP, note);
  await root.getByRole('button', { name: /^continue/i }).first().click();
  const tab = root.getByRole('tab', { name: /^Upload/ }).first(); await tab.waitFor({ timeout: 60000 }); await tab.click();
  await root.locator('#guided-video-upload').setInputFiles(source); await page.waitForTimeout(4000);
  await goToStep3(page, root);
  const file = path.join(OUT, `${kind}.mp4`);
  const r = await renderFromStep3(page, root, file, note, OUT, { renderSeconds: '4' });
  if (hideLayers) {
    for (const l of await root.locator('button[aria-label^="Hide "]').evaluateAll((e) => e.map((x) => x.getAttribute('aria-label')))) await root.locator(`button[aria-label="${l}"]`).first().click().catch(() => {});
    await page.waitForTimeout(1200);
    note('layers hidden', await root.locator('button[aria-label^="Show "]').evaluateAll((e) => e.map((x) => x.getAttribute('aria-label'))));
  }
  await r.approveAndRender();
  const exp = root.locator('[data-testid="export-qa"]'); await exp.waitFor({ timeout: 180000 });
  await expect(exp).toHaveAttribute('data-ok', /true|false/, { timeout: 180000 });
  await page.waitForTimeout(1500);
  const rows = await root.locator('[data-testid="export-qa"] [data-testid*="export-qa-"]').evaluateAll((els) => els.map((e) => ({ id: e.getAttribute('data-testid'), status: /-pass-/.test(e.getAttribute('data-testid') || '') ? 'pass' : (/^\s*✕|^\s*×|^\s*x\b/i.test(e.textContent || '') ? 'fail' : ((e.textContent || '').trim().startsWith('!') ? 'warn' : (e.getAttribute('data-status') || 'other'))), text: (e.textContent || '').replace(/\s+/g, ' ').slice(0, 300) })));
  const dataOk = await exp.getAttribute('data-ok');
  await page.screenshot({ path: path.join(EV, `qa-black-${kind}-panel.png`) });
  const row = rows.find((x) => /blackFrames/.test(x.id ?? ''));
  const p = probeFile(file);
  const lumas = [0.2, 2, 3.7].map((t) => luma(file, t));
  note('result', { blackFramesRow: row, exportOk: dataOk, codec: p.v?.codec_name, duration: p.duration, lumas });
  expectNoPaid(net);
  await ctx.close();
  return { kind, row, exportOk: dataOk, rows, codec: p.v?.codec_name, duration: p.duration, ffmpegLumaStartMiddleEnd: lumas };
}

test('QA-018: a real export with picture passes "No black frames", a real black export fails it', async ({ browser }) => {
  fs.mkdirSync(EV, { recursive: true });
  const good = await runCase(browser, 'good', mkSource('moving.webm', 'testsrc2=size=640x360:rate=24:duration=6'), false);
  const black = await runCase(browser, 'black', mkSource('black.webm', 'color=c=black:size=640x360:rate=24:duration=6'), true);
  fs.writeFileSync(path.join(EV, 'qa-black-frames.json'), JSON.stringify({ method: 'export quality check of the exported file (frames decoded in the browser) and ffmpeg signalstats YAVG of the same file', good, black }, null, 2));
  expect(good.row?.status, 'a picture: No black frames passes').toBe('pass');
  expect(Math.min(...good.ffmpegLumaStartMiddleEnd), "ffmpeg agrees the good export is not black").toBeGreaterThan(30);
  // The export ends on a brand end frame that cannot be hidden (ffmpeg: bright), so the black picture is start + middle only. The panel must say exactly that.
  const [a, b, c] = black.ffmpegLumaStartMiddleEnd;
  expect(a < 20 && b < 20, 'ffmpeg: start and middle of the black export are black').toBe(true);
  expect(c, 'ffmpeg: the end frame is not black').toBeGreaterThan(30);
  expect(black.row?.status, 'a black export is NOT passed: the check flags it').not.toBe('pass');
  expect(black.row?.text).toMatch(/start, middle of the video are black/i);
});
