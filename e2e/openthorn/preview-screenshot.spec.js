/* global window, document, localStorage, process, createImageBitmap */
// Smart Website Builder: the thumbnail of a project is taken by running the project's code in the browser of whoever has it open. A project can be
// shared, so that code is another person's and must never run with this site's origin, where the visitor's session lives.
import { test, expect } from '@playwright/test';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

test.use({ launchOptions: process.env.PW_CHROMIUM_PATH ? { executablePath: process.env.PW_CHROMIUM_PATH } : {} });

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const SECRET = 'visitor-session-secret';
const RED = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="8" height="8"><rect width="8" height="8" fill="#ff0000"/></svg>');
let server; let cdn; let base; let cdnBase; let bundle;

const listen = (handler) => new Promise((res) => { const s = http.createServer(handler).listen(0, '127.0.0.1', () => res(s)); });
test.beforeAll(async () => {
  const out = await build({ entryPoints: [path.join(ROOT, 'apps/openthorn/src/lib/preview-screenshot.ts')], bundle: true, write: false, format: 'iife', globalName: 'Shot', logLevel: 'silent' });
  bundle = out.outputFiles[0].text;
  server = await listen((q, r) => { r.setHeader('content-type', q.url === '/shot.js' ? 'text/javascript' : 'text/html'); r.end(q.url === '/shot.js' ? bundle : '<!doctype html><title>Builder</title><body><script src="/shot.js"></script>'); });
  cdn = await listen((q, r) => { if (!q.url.startsWith('/locked')) r.setHeader('access-control-allow-origin', '*'); r.setHeader('content-type', 'image/svg+xml'); r.end('<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><rect width="10" height="10" fill="#00ff00"/></svg>'); });
  base = `http://127.0.0.1:${server.address().port}/`; cdnBase = `http://127.0.0.1:${cdn.address().port}`;
});
test.afterAll(() => { server?.close(); cdn?.close(); });

const doc = (head, body) => `<!DOCTYPE html>\n<html lang="en">\n<head>\n<meta charset="UTF-8">${head}</head>\n<body>${body}</body>\n</html>`;

/** Runs the real capture in the builder's page and reads pixels of the picture it gives back. */
async function capture(page, html, points = {}) {
  await page.goto(base);
  await page.evaluate((s) => localStorage.setItem('visitor-session', s), SECRET);
  return page.evaluate(async ({ html, points }) => {
    const blob = await window.Shot.capturePreviewThumbnail(html);
    const out = { type: blob?.type, size: blob?.size, pixels: {}, frames: document.querySelectorAll('iframe').length, pwned: window.__PWNED || '' };
    if (!blob) return out;
    const bmp = await createImageBitmap(blob); out.width = bmp.width; out.height = bmp.height;
    const c = document.createElement('canvas'); c.width = bmp.width; c.height = bmp.height; const g = c.getContext('2d'); g.drawImage(bmp, 0, 0);
    for (const [k, [x, y]] of Object.entries(points)) out.pixels[k] = [...g.getImageData(x, y, 1, 1).data].slice(0, 3);
    return out;
  }, { html, points });
}

test('a shared project cannot read the session of the person who has it open, or touch their page', async ({ page }) => {
  const steal = `<script>try { parent.__PWNED = localStorage.getItem('visitor-session') || 'reached'; parent.document.title = 'PWNED'; } catch (e) { parent.postMessage({ attack: 'blocked:' + self.origin }, '*'); }</script>`;
  await page.addInitScript(() => { window.__said = []; window.addEventListener('message', (e) => window.__said.push(e.data?.attack || '')); });
  const shot = await capture(page, doc('', `<h1>Hi</h1>${steal}`));
  expect(shot.pwned).toBe('');
  expect(await page.title()).toBe('Builder');
  expect(await page.evaluate(() => window.__said.filter(Boolean))).toEqual(['blocked:null']);   // it did run, with an origin of its own
  expect(shot.type).toBe('image/png');   // and the project still gets its thumbnail
});

test('the thumbnail still shows the project: styles, variables, script-made content, pictures, finished animations', async ({ page }) => {
  const css = `<style>:root{--brand:#0000ff} body{margin:0;background:#102030} div{position:absolute;width:100px;height:100px}
    .var{left:0;top:0;background:var(--brand)} .made{left:200px;top:0;background:#ffff00} .bg{left:600px;top:0;background-image:url("${cdnBase}/bg.svg");background-size:cover}
    .in{left:800px;top:0;background:#ff00ff;opacity:0;animation:in 1s 2s forwards} .raf{left:0;top:200px;background:#ff8000} @keyframes in{to{opacity:1}} .row > .kid{left:1000px;top:0;background:#00ffff}
    .fixed{position:fixed;left:auto;right:0;bottom:0;background:#ffffff}</style>`;
  const body = `<div class="var"></div><img src="${cdnBase}/a.svg" style="position:absolute;left:400px;top:0;width:100px;height:100px"><img src="${RED}" style="position:absolute;left:400px;top:200px;width:100px;height:100px">
    <img src="${cdnBase}/locked.svg" style="position:absolute;left:0;top:400px;width:100px;height:100px"><div class="bg"></div><div class="in"></div><section class="row"><div class="kid"></div></section><div class="fixed"></div>
    <p>A &amp; B &lt;c&gt; \u000b caf\u00e9</p><script>document.body.insertAdjacentHTML('beforeend','<div class="made"></div>');
      const f = document.createElement('div'); f.className = 'raf'; f.style.opacity = 0; document.body.append(f); let n = 0; const step = () => { f.style.opacity = Math.min(1, (n += 1) / 20); if (n < 20) requestAnimationFrame(step); }; requestAnimationFrame(step);</script>`;
  const at = (x, y) => [x / 2 + 25, y / 2 + 25];
  const shot = await capture(page, doc(css, body), { page: [320, 300], variable: at(0, 0), made: at(200, 0), img: at(400, 0), data: at(400, 200), bg: at(600, 0), anim: at(800, 0), child: at(1000, 0), raf: at(0, 200), fixed: [630, 390] });
  expect(shot).toMatchObject({ type: 'image/png', width: 640, height: 400, frames: 0 });
  expect(shot.pixels).toEqual({ page: [16, 32, 48], variable: [0, 0, 255], made: [255, 255, 0], img: [0, 255, 0], data: [255, 0, 0], bg: [0, 255, 0], anim: [255, 0, 255], child: [0, 255, 255], raf: [255, 128, 0], fixed: [255, 255, 255] });
});

test('what the frame sends is untrusted: only a picture of the right kind and size is accepted, and only from that frame', async ({ page }) => {
  test.setTimeout(90_000);
  const send = (js) => doc('', `<script>${js}</script>`);
  const bad = [
    `parent.postMessage({ __bloomShot: 'png', png: new TextEncoder().encode('<script>alert(1)<\\/script>').buffer }, '*')`,
    `parent.postMessage({ __bloomShot: 'png', png: 'data:text/html,x' }, '*')`,
    `const c = document.createElement('canvas'); c.width = 5000; c.height = 400; c.toBlob(async (b) => parent.postMessage({ __bloomShot: 'png', png: await b.arrayBuffer() }, '*'))`,
  ];
  for (const js of bad) expect((await capture(page, send(js))).type, js).toBeUndefined();
  // another window on the page answers first with a valid-looking message: ignored, the project's own picture wins
  await page.goto(base);
  const px = await page.evaluate(async (html) => {
    const c = document.createElement('canvas'); c.width = 640; c.height = 400; const g = c.getContext('2d'); g.fillStyle = '#f00'; g.fillRect(0, 0, 640, 400);
    const fake = await (await new Promise((r) => c.toBlob(r))).arrayBuffer();
    const p = window.Shot.capturePreviewThumbnail(html); window.postMessage({ __bloomShot: 'png', png: fake }, '*');
    const bmp = await createImageBitmap(await p); g.drawImage(bmp, 0, 0); return [...g.getImageData(9, 9, 1, 1).data].slice(0, 3);
  }, doc('<style>body{background:#00f}</style>', 'x'));
  expect(px).toEqual([0, 0, 255]);
});

test('a see-through page background is painted once', async ({ page }) => {
  for (const [name, css] of [['body', 'body{background:rgba(255,0,0,.5)}'], ['html', 'html{background:rgba(255,0,0,.5)}']]) {
    const shot = await capture(page, doc(`<style>${css}</style>`, '<p></p>'), { margin: [1, 1], middle: [320, 200] });
    for (const [at, [r, g, b]] of Object.entries(shot.pixels)) expect([r, Math.abs(g - 127) <= 2, Math.abs(b - 127) <= 2], `${name} ${at}: ${[r, g, b]}`).toEqual([255, true, true]);
  }
});
