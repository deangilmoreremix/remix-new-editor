import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import http from 'node:http';
import { after, before, describe, it } from 'node:test';
import sharp from 'sharp';
import { runAudit } from '../src/audit.mjs';
import { dominantColours } from '../src/checks/images.mjs';
import { listen } from './fixture.mjs';

const NOW = Date.parse('2026-06-01T12:00:00Z');
const fakes = { now: () => NOW, allowPrivate: ['127.0.0.1'], probeTls: async () => ({ authorized: true, protocol: 'TLSv1.3', validTo: new Date(NOW + 90 * 86_400_000).toISOString(), issuer: 'CA' }), rdap: async () => null, resolver: { resolveMx: async () => [], resolveTxt: async () => [] } };
const find = (r, id) => r.categories.find((c) => c.id === id);
const text = (c) => c.findings.map((f) => `${f.severity}: ${f.text}`).join('\n');

const solid = (w, h, c) => sharp({ create: { width: w, height: h, channels: 3, background: c } }).png().toBuffer();
async function noisy(w, h) { const raw = Buffer.alloc(w * h * 3); let x = 12345; for (let i = 0; i < raw.length; i++) { x = (x * 1103515245 + 12345) & 0x7fffffff; raw[i] = x >> 16; } return sharp(raw, { raw: { width: w, height: h, channels: 3 } }).jpeg({ quality: 95 }).toBuffer(); }

function site(images, { og = '/share.png', logo = '/logo.png', pics = ['/hero.jpg', '/a.png', '/b.png'] } = {}) {
  return (port) => new Promise((resolve) => {
    const s = http.createServer((req, res) => {
      const p = new URL(req.url, 'http://x').pathname;
      if (images[p]) { res.writeHead(200, { 'content-type': images[p].type }); return res.end(images[p].body); }
      if (p === '/') { res.writeHead(200, { 'content-type': 'text/html' }); return res.end(`<!doctype html><html lang="en"><head><title>Acme</title><meta property="og:image" content="${og}"></head><body><header><img class="logo" src="${logo}" alt="Acme logo"></header><main>${pics.map((u) => `<img src="${u}" alt="">`).join('')}</main></body></html>`); }
      res.writeHead(404, { 'content-type': 'text/plain' }); res.end('no');
    });
    s.listen(port, '127.0.0.1', () => resolve(s));
  });
}

describe('image and logo check', () => {
  let good; let goodPort; let bad; let badPort;
  before(async () => {
    const hero = await noisy(1600, 1000);
    ({ server: good, port: goodPort } = await listen(site({
      '/share.png': { type: 'image/png', body: await solid(1200, 630, '#e67e22') },
      '/logo.png': { type: 'image/png', body: await solid(400, 120, '#0057b8') },
      '/hero.jpg': { type: 'image/jpeg', body: hero }, '/a.png': { type: 'image/png', body: await solid(300, 200, '#cccccc') }, '/b.png': { type: 'image/png', body: await solid(300, 200, '#dddddd') },
    })));
    ({ server: bad, port: badPort } = await listen(site({
      '/share.png': { type: 'image/png', body: await solid(300, 300, '#e67e22') },
      '/logo.png': { type: 'image/png', body: await solid(80, 40, '#0057b8') },
      '/a.png': { type: 'text/html', body: '<h1>not an image</h1>' },
    }, { pics: ['/missing.jpg', '/a.png'] })));
  });
  after(() => { good.close(); bad.close(); });

  it('passes a correct share picture and sharp logo, flags the heavy hero and reads the logo colours', async () => {
    const r = await runAudit(`http://127.0.0.1:${goodPort}/`, fakes);
    const im = find(r, 'images');
    const t = text(im);
    assert.match(t, /pass: The share picture is 1200 × 630/);
    assert.match(t, /pass: The logo is 400 × 120/);
    assert.match(t, /(warn|fail): 1 of 3 sampled homepage pictures are over 300 KB/);
    assert.deepEqual(im.data.share, { width: 1200, height: 630, bytes: im.data.share.bytes, format: 'png' });
    assert.equal(im.data.colours[0].hex, '#0057b8');
    assert.equal(im.data.colourSource, 'logo');
    assert.ok(im.data.colours[0].share >= 90);
  });

  it('flags a small share picture, a blurry logo, a missing picture and a file that is not a picture', async () => {
    const t = text(find(await runAudit(`http://127.0.0.1:${badPort}/`, fakes), 'images'));
    assert.match(t, /fail: The share picture is tiny \(300 × 300\)/);
    assert.match(t, /warn: The share picture's shape \(1\.00:1\)/);
    assert.match(t, /warn: The logo is only 80 × 40/);
    assert.match(t, /fail: 1 picture on the homepage fails to load/);
  });

  it('treats an empty og:image as "no share picture", not as the homepage being a broken picture', async () => {
    const s = await listen(site({ '/logo.png': { type: 'image/png', body: await solid(400, 120, '#0057b8') } }, { og: '', pics: [] }));
    try {
      const t = text(find(await runAudit(`http://127.0.0.1:${s.port}/`, fakes), 'images'));
      assert.match(t, /info: No share picture is set/);
      assert.doesNotMatch(t, /share picture (is not|answers|fails)/i);
      assert.doesNotMatch(t, /not a picture/i);
    } finally { s.server.close(); }
  });

  it('reports an address that does not answer', async () => {
    const s = await listen(site({}, { og: '/gone.png', logo: '/nologo.png', pics: [] }));
    try { const t = text(find(await runAudit(`http://127.0.0.1:${s.port}/`, fakes), 'images')); assert.match(t, /fail: The social share picture answers 404/); } finally { s.server.close(); }
  });

  it('refuses to decode a picture bomb instead of using all memory', async () => {
    // A valid PNG header that claims 40000 × 40000 pixels (1.6 billion), far over the limit.
    const sig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    const chunk = (type, body) => { const len = Buffer.alloc(4); len.writeUInt32BE(body.length); const crc = Buffer.alloc(4); crc.writeInt32BE(crc32(Buffer.concat([Buffer.from(type), body]))); return Buffer.concat([len, Buffer.from(type), body, crc]); };
    const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(40000, 0); ihdr.writeUInt32BE(40000, 4); ihdr[8] = 8; ihdr[9] = 2;
    const bomb = Buffer.concat([sig, chunk('IHDR', ihdr), chunk('IDAT', Buffer.from([0x78, 0x9c, 0x03, 0x00, 0x00, 0x00, 0x00, 0x01])), chunk('IEND', Buffer.alloc(0))]);
    const t0 = Date.now();
    await assert.rejects(() => dominantColours(bomb));
    assert.ok(Date.now() - t0 < 3000);
  });

  it('dominantColours ignores white, black and grey', async () => {
    const half = await sharp({ create: { width: 40, height: 40, channels: 3, background: '#ffffff' } }).composite([{ input: await solid(20, 40, '#e11d48'), left: 0, top: 0 }]).png().toBuffer();
    const c = await dominantColours(half);
    assert.equal(c.length, 1);
    assert.match(c[0].hex, /^#e[0-3]1[c-f][3-5]/i);
    assert.deepEqual(await dominantColours(await solid(40, 40, '#808080')), []);
  });
});

function crc32(buf) { let c; let crc = 0xffffffff; for (let n = 0; n < buf.length; n++) { c = (crc ^ buf[n]) & 0xff; for (let k = 0; k < 8; k++) c = c & 1 ? (c >>> 1) ^ 0xedb88320 : c >>> 1; crc = (crc >>> 8) ^ c; } return (crc ^ 0xffffffff) | 0; }
