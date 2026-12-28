/* global process */
// Real-Chromium check of the visitor's Video response request with fake camera and microphone devices
// (--use-fake-device-for-media-stream --use-fake-ui-for-media-stream). It records 3 seconds, ticks consent and
// reaches the upload call. The network endpoint is STUBBED: no server, database or bucket is involved.
//   npx playwright test --config=playwright.video-response.config.js
// Needs a Chrome binary: set CHROME_PATH, or it uses /usr/bin/google-chrome.
import { test, expect, chromium } from '@playwright/test';
import { build } from 'esbuild';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../..');

test('records 3 seconds with fake devices and posts the take to video-response', async () => {
  const out = await build({
    entryPoints: [path.join(here, 'fixtures/videoResponseHarness.jsx')], bundle: true, write: false, format: 'iife', platform: 'browser',
    jsx: 'automatic', loader: { '.js': 'jsx' }, absWorkingDir: root,
    define: { 'import.meta.env': '{"VITE_SUPABASE_URL":"https://stub.supabase.test","VITE_SUPABASE_ANON_KEY":"anon-test-key"}', 'process.env.NODE_ENV': '"production"' },
  });
  const browser = await chromium.launch({
    executablePath: process.env.CHROME_PATH || '/usr/bin/google-chrome',
    args: ['--no-sandbox', '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', '--autoplay-policy=no-user-gesture-required'],
  });
  const ctx = await browser.newContext({ permissions: ['camera', 'microphone'] });
  const page = await ctx.newPage();
  const sent = [];
  await ctx.route('https://stub.supabase.test/**', async (route) => {
    const req = route.request();
    const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': 'POST, OPTIONS' };
    if (req.method() === 'OPTIONS') { await route.fulfill({ status: 204, headers: cors }); return; } // the browser's CORS preflight
    sent.push({ url: req.url(), method: req.method(), type: req.headers()['content-type'], body: req.postDataBuffer() });
    await route.fulfill({ status: 200, contentType: 'application/json', headers: cors, body: JSON.stringify({ ok: true, id: 'stub-id' }) });
  });
  // A secure (https) origin, as on a real page, or the browser hides the camera API. The page itself is served by a route.
  await ctx.route('https://harness.test/', (route) => route.fulfill({ contentType: 'text/html', body: '<!doctype html><html><body><div id="root"></div></body></html>' }));
  await page.goto('https://harness.test/');
  await page.addScriptTag({ content: out.outputFiles[0].text });

  await page.getByRole('button', { name: 'Record a video reply' }).click();
  await expect(page.getByRole('button', { name: 'Start recording' })).toBeVisible();
  expect(sent).toHaveLength(0);
  await page.getByRole('button', { name: 'Start recording' }).click();
  await page.waitForTimeout(3200);
  await page.getByRole('button', { name: 'Stop' }).click();
  await expect(page.getByLabel('Preview of your reply')).toBeVisible();
  const send = page.getByRole('button', { name: 'Send my reply' });
  await expect(send).toBeDisabled();
  await page.getByRole('checkbox').check();
  await send.click();
  await expect(page.getByText('Your video reply was sent')).toBeVisible();

  expect(sent).toHaveLength(1);
  expect(sent[0]).toMatchObject({ url: 'https://stub.supabase.test/functions/v1/video-response', method: 'POST' });
  expect(sent[0].type).toMatch(/^multipart\/form-data/);
  const text = sent[0].body.toString('latin1');
  expect(text).toContain('name="pageId"\r\n\r\npage00001');
  expect(text).toContain('name="consent"\r\n\r\ntrue');
  const dur = Number(/name="durationS"\r\n\r\n([0-9.]+)/.exec(text)?.[1]);
  expect(dur).toBeGreaterThan(2.8); expect(dur).toBeLessThan(4.5);
  expect(sent[0].body.length).toBeGreaterThan(5000); // a real encoded video, not an empty file
  // Real container magic bytes: WebM (EBML) or MP4 (ftyp), which is what the server sniffs.
  const start = sent[0].body.indexOf(Buffer.from('\r\n\r\n', 'latin1'), sent[0].body.indexOf('name="file"')) + 4;
  const head = sent[0].body.subarray(start, start + 12);
  const isWebm = head[0] === 0x1a && head[1] === 0x45 && head[2] === 0xdf && head[3] === 0xa3;
  const isMp4 = head.subarray(4, 8).toString('latin1') === 'ftyp';
  expect(isWebm || isMp4).toBe(true);
  await browser.close();
});
