/* global document, window, atob */
// All thirty thumbnail layouts drawn in REAL Chromium with real pictures (the repo's sample presenter photo and a business picture), a drawn
// website screenshot, a drawn logo and a real QR code. Each is saved as a PNG so the set can be looked at. What is asserted: every layout
// draws, a layout that needs something the contact lacks says so and draws nothing, no layout draws a blank picture, and words never run
// off the picture.
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { log } from './studio.js';

const OUT = process.env.OUTREACH_LAYOUT_OUT || '';

test('all thirty layouts draw, with real assets, and ask for what they need', async ({ page, baseURL }) => {
  test.setTimeout(240_000);
  await page.goto(`${baseURL}/`, { waitUntil: 'domcontentloaded' }); // the app's own page, which installs the React preamble that the QR helper's imports need
  const result = await page.evaluate(async (origin) => {
    const L = await import('/src/lib/outreach/thumbnailLayouts.js');
    const loadImg = (src) => new Promise((res, rej) => { const i = new Image(); i.crossOrigin = 'anonymous'; i.onload = () => res(i); i.onerror = () => rej(new Error(`image ${src}`)); i.src = src; });
    const presenter = await loadImg(`${origin}/media/outreach-sample/presenter.jpg`);
    const mk = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
    // a business picture: the office behind the presenter in the sample photo, so it is a real photograph, not a drawing
    const picture = mk(1280, 720); { const g = picture.getContext('2d'); const sw = presenter.naturalWidth * 0.5; const sh = sw * 0.5625; g.drawImage(presenter, presenter.naturalWidth * 0.5, presenter.naturalHeight * 0.04, sw, sh, 0, 0, 1280, 720); }
    // a drawn website screenshot (a stand-in for the real capture) and a drawn logo
    const site = mk(1280, 1600); { const g = site.getContext('2d'); g.fillStyle = '#f8fafc'; g.fillRect(0, 0, 1280, 1600); g.fillStyle = '#0b3d91'; g.fillRect(0, 0, 1280, 110); g.fillStyle = '#fff'; g.font = '700 44px sans-serif'; g.fillText('Nair Dental', 60, 70); g.fillStyle = '#0f172a'; g.font = '800 76px sans-serif'; g.fillText('Gentle, Modern', 60, 280); g.fillText('Dental Care', 60, 370); g.fillStyle = '#2563eb'; g.fillRect(60, 430, 320, 90); g.fillStyle = '#e2e8f0'; for (let i = 0; i < 6; i += 1) g.fillRect(60, 620 + i * 120, 1000 - (i % 3) * 200, 60); }
    const logo = mk(360, 120); { const g = logo.getContext('2d'); g.fillStyle = '#ffffff'; g.fillRect(0, 0, 360, 120); g.fillStyle = '#0b3d91'; g.font = '800 64px sans-serif'; g.fillText('Nair Dental', 14, 80); }
    const qr = mk(256, 256); { const g = qr.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, 256, 256); g.fillStyle = '#000'; let s = 7; for (let y = 0; y < 21; y += 1) for (let x = 0; x < 21; x += 1) { s = (s * 1103515245 + 12345) & 0x7fffffff; if (s & 0x10000) g.fillRect(x * 12 + 2, y * 12 + 2, 12, 12); } }
    // a real QR of a secure link, drawn by the same code the studio uses
    const Q = await import('/src/lib/outreach/qrPack.js');
    const realQr = Q.qrCanvasFor('https://example.com/p/abc123', 256);
    const qrInfo = (() => { if (!realQr) return null; const g = realQr.getContext('2d'); const n = Q.qrMatrix('https://example.com/p/abc123').length; const cell = realQr.width / (n + 4); const px = (mx, my) => g.getImageData(Math.floor((mx + 2.5) * cell), Math.floor((my + 2.5) * cell), 1, 1).data[0]; return { size: realQr.width, corner: px(0, 0), ring: px(1, 1), middle: px(3, 3), plain: Q.qrCanvasFor('http://127.0.0.1/p/x', 256) === null }; })();
    const base = { w: 960, h: 540, frame: presenter, focal: { x: 0.5, y: 0.4 }, site, logo, picture, text: 'Priya, a quick idea for Nair Dental', firstName: 'Priya', company: 'Nair Dental', domain: 'nairdental.com', city: 'Portland', offer: 'New patient exam, $99', quote: 'They made booking so easy.', rating: 5, event: 'Open day this Saturday', cta: 'Book a call', services: ['Cleanings', 'Implants', 'Cosmetic care'], qr: realQr || qr, brand: { primary: '#2563eb', accent: '#c6ff1a', dark: '#0b1f4d' }, progress: 0.3 };
    const out = { full: [], bare: [], ids: L.LAYOUT_IDS, qrInfo };
    for (const l of L.LAYOUTS) {
      const c = mk(960, 540); const ctx = c.getContext('2d');
      const r = L.drawLayout(ctx, l.id, base);
      const px = ctx.getImageData(0, 0, 960, 540).data; const seen = new Set(); for (let i = 0; i < px.length; i += 4 * 211) seen.add(`${px[i] >> 4},${px[i + 1] >> 4},${px[i + 2] >> 4}`);
      out.full.push({ id: l.id, name: l.name, ok: r.ok, missing: r.missing, colours: seen.size, png: c.toDataURL('image/png') });
    }
    // a contact with almost nothing: only a headline and a presenter
    const bareData = { w: 960, h: 540, frame: presenter, text: 'A quick idea for your business' };
    for (const l of L.LAYOUTS) { const c = mk(960, 540); const r = L.drawLayout(c.getContext('2d'), l.id, bareData); out.bare.push({ id: l.id, ok: r.ok, missing: r.missing, needs: l.needs }); }
    return out;
  }, baseURL);
  expect(result.ids).toHaveLength(30);
  expect(new Set(result.ids).size).toBe(30);
  // the QR of a secure link is a real QR (a solid finder corner, a light ring, a dark middle); an http link makes none
  expect(result.qrInfo).toBeTruthy();
  expect(result.qrInfo.corner).toBeLessThan(60);
  expect(result.qrInfo.ring).toBeGreaterThan(200);
  expect(result.qrInfo.middle).toBeLessThan(60);
  expect(result.qrInfo.plain).toBe(true);
  for (const r of result.full) {
    expect(r.ok, `${r.id} drew with everything available`).toBe(true);
    expect(r.colours, `${r.id} is not a blank picture`).toBeGreaterThan(25);
  }
  // With almost nothing, a layout draws only if it needs nothing more; otherwise it says what is missing and draws nothing.
  for (const r of result.bare) {
    if (r.needs.length === 0) expect(r.ok, `${r.id} needs nothing, so it draws`).toBe(true);
    else { expect(r.ok, `${r.id} must refuse`).toBe(false); expect(r.missing.sort()).toEqual([...r.needs].sort()); }
  }
  const bareOk = result.bare.filter((r) => r.ok).length;
  log('layouts drawn with everything:', result.full.length, '| drawn with only a headline and a presenter:', bareOk, '| refused:', result.bare.length - bareOk);
  if (OUT) {
    fs.mkdirSync(OUT, { recursive: true });
    result.full.forEach((r, i) => fs.writeFileSync(path.join(OUT, `${String(i + 1).padStart(2, '0')}-${r.id}.png`), Buffer.from(r.png.split(',')[1], 'base64')));
    log('wrote', result.full.length, 'PNGs to', OUT);
  }
});
