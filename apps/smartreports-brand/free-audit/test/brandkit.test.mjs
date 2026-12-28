// The brand kit: only what the audit found on the site, labelled that way, escaped, and served to its owner only.
import assert from 'node:assert/strict';
import http from 'node:http';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, describe, it } from 'node:test';
import { runAudit } from '../src/audit.mjs';
import { brandKitHtml, buildBrandKit } from '../src/brandkit.mjs';
import { createFreeAuditRoutes, createJobStore } from '../src/routes.mjs';
import { goodSite, listen } from './fixture.mjs';

const NOW = Date.parse('2026-06-01T12:00:00Z');
const fakes = {
  now: () => NOW, allowPrivate: ['127.0.0.1'],
  probeTls: async () => ({ authorized: true, protocol: 'TLSv1.3', validTo: new Date(NOW + 90 * 86_400_000).toISOString(), issuer: 'Test CA' }),
  rdap: async () => null, resolver: { resolveMx: async () => [], resolveTxt: async () => [] },
};
const f = (value, source = 'https://acme.test/') => ({ value, availability: value === null ? 'not_found' : 'found', source, collectedAt: '2026-06-01T12:00:00.000Z' });
const mini = (over = {}) => ({
  host: 'acme.test', url: 'https://acme.test/', startedAt: '2026-06-01T12:00:00.000Z', categories: [{ id: 'brand', data: { neutrals: [{ hex: '#ffffff' }, { hex: '#222222' }] } }], palette: [],
  profile: { collectedAt: '2026-06-01T12:00:00.000Z',
    identity: { name: f('Acme Plumbing'), description: f('Fast plumbing in Austin.') },
    media: { logo: f('https://acme.test/logo.png'), brandColors: f(['#0057B8', '#e67e22', 'not-a-colour', '#0057b8']), fonts: f(['Inter', 'Georgia']), photos: f([{ url: 'https://acme.test/a.jpg' }, { url: 'javascript:alert(1)' }, 'data:text/html,x', { url: 'https://u:p@acme.test/b.jpg' }]), shareImage: f('https://acme.test/share.png') },
    marketing: { headlines: f([{ text: 'Second', level: 'h2' }, { text: 'Austin’s trusted plumber', level: 'h1' }]) } },
  ...over,
});

describe('brand kit data', () => {
  it('collects the logo, colours, fonts, words and pictures the audit found, with their sources', () => {
    const k = buildBrandKit(mini());
    assert.equal(k.kind, 'brand-kit'); assert.equal(k.business, 'Acme Plumbing'); assert.match(k.note, /not a brand guideline the business published/);
    assert.equal(k.logo.url, 'https://acme.test/logo.png'); assert.equal(k.logo.collectedAt, '2026-06-01T12:00:00.000Z');
    assert.deepEqual(k.colors.map((c) => c.hex), ['#0057b8', '#e67e22'], 'lower-cased, de-duplicated, junk dropped');
    assert.equal(k.colors[0].rgb, '0, 87, 184'); assert.ok(k.colors[0].onWhite > 4.5 && k.colors[0].onBlack < 4.5);
    assert.deepEqual(k.neutrals, ['#ffffff', '#222222']); assert.deepEqual(k.fonts, ['Inter', 'Georgia']);
    assert.equal(k.description, 'Fast plumbing in Austin.'); assert.equal(k.mainHeadline, 'Austin’s trusted plumber', 'the h1 is preferred');
    assert.equal(k.sharePicture.url, 'https://acme.test/share.png');
    assert.deepEqual(k.photographs, ['https://acme.test/a.jpg'], 'javascript:, data: and addresses with a password are dropped');
    assert.equal(k.tagline, null, 'a tagline is never guessed'); assert.deepEqual(k.notFound, []);
    assert.equal(k.sources.colors.source, 'https://acme.test/');
  });

  it('lists what was not found and invents nothing for it', () => {
    const k = buildBrandKit(mini({ profile: { identity: { name: f(null), description: f(null) }, media: { logo: f(null), brandColors: f(null), fonts: f(null), photos: f(null), shareImage: f(null) }, marketing: { headlines: f(null) } } }));
    assert.equal(k.business, 'acme.test'); assert.equal(k.logo, null); assert.deepEqual(k.colors, []); assert.deepEqual(k.fonts, []); assert.equal(k.description, null); assert.equal(k.mainHeadline, null);
    assert.deepEqual(k.notFound, ['logo', 'colours', 'fonts', 'description', 'main headline', 'share picture', 'photographs']);
    assert.equal(buildBrandKit(null), null); assert.equal(buildBrandKit({}), null); assert.equal(brandKitHtml(null), null);
  });

  it('takes a logo address with sign-in details or a non-web scheme as no logo', () => {
    for (const bad of ['javascript:alert(1)', 'data:image/png;base64,AAAA', 'https://user:pw@acme.test/l.png', '/logo.png', 'ftp://acme.test/l.png']) assert.equal(buildBrandKit(mini({ profile: { ...mini().profile, media: { ...mini().profile.media, logo: f(bad) } } })).logo, null, bad);
  });
});

describe('brand kit page', () => {
  it('is one script-free page that says it was detected from the site, shows swatches with contrast, and lists what is missing', () => {
    const html = brandKitHtml(buildBrandKit(mini()));
    assert.match(html, /<title>Acme Plumbing brand kit \(detected from the site\)<\/title>/); assert.match(html, /detected from <strong>acme\.test<\/strong> on 2026-06-01/);
    assert.match(html, /#0057b8/); assert.match(html, /4\.\d:1 on white|\d\.\d:1 on white/); assert.match(html, /Inter/);
    assert.match(html, /Tagline.*Not detected/s);
    assert.ok(!/<script/i.test(html)); assert.match(html, /Content-Security-Policy" content="default-src 'none'/);
    assert.match(html, /referrerpolicy="no-referrer"/);
    assert.match(brandKitHtml(buildBrandKit(mini({ profile: { identity: { name: f(null), description: f(null) }, media: { logo: f(null), brandColors: f(null), fonts: f(null), photos: f(null), shareImage: f(null) }, marketing: { headlines: f(null) } } }))), /Not found: logo, colours, fonts/);
  });

  it('escapes everything taken from the website, so a hostile site cannot add markup', () => {
    const evil = '"><img src=x onerror=alert(1)><script>alert(2)</script>';
    const html = brandKitHtml(buildBrandKit(mini({ host: 'acme.test', profile: { ...mini().profile, identity: { name: f(evil), description: f(evil) }, media: { ...mini().profile.media, fonts: f([evil]), logo: f(`https://acme.test/l.png?x=${encodeURIComponent(evil)}&a="b"`) }, marketing: { headlines: f([{ text: evil, level: 'h1' }]) } } })));
    assert.ok(!html.includes('<script>alert') && !html.includes('<img src=x'), 'no raw markup from the site');
    assert.ok(html.includes('&lt;script&gt;'));
    assert.equal((html.match(/<script/gi) || []).length, 0);
  });
});

describe('brand kit download', () => {
  let site; let dir; let store; let web; let port; let id;
  before(async () => {
    const l = await listen(goodSite); site = l.server;
    const report = await runAudit(`http://127.0.0.1:${l.port}/`, { ...fakes, hint: { name: 'Acme Plumbing' } });
    dir = mkdtempSync(join(tmpdir(), 'bk-'));
    store = createJobStore({ dir, run: async () => structuredClone(report), now: () => NOW });
    const routes = createFreeAuditRoutes({ store, now: () => NOW });
    web = http.createServer((req, res) => { const sub = req.headers['x-test-sub'] || 'me'; if (!routes.handle(req, res, { sub })) { res.writeHead(404); res.end(); } });
    port = await new Promise((r) => web.listen(0, '127.0.0.1', () => r(web.address().port)));
    ({ id } = store.submit('me', 'http://127.0.0.1:9/'));
    for (let i = 0; i < 300 && store.get('me', id).status !== 'done'; i++) await new Promise((r) => setTimeout(r, 20));
  });
  after(() => { web.close(); site.close(); rmSync(dir, { recursive: true, force: true }); });
  const get = (path, sub = 'me') => new Promise((resolve, reject) => {
    http.get({ host: '127.0.0.1', port, path: `/_gate/free-audit${path}`, headers: { 'x-test-sub': sub } }, (res) => { const c = []; res.on('data', (d) => c.push(d)); res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(c) })); }).on('error', reject);
  });

  it('serves the page and the JSON as attachments to the owner, with a locked-down policy', async () => {
    const h = await get(`/api/jobs/${id}/brand-kit.html`);
    assert.equal(h.status, 200); assert.match(h.headers['content-type'], /^text\/html/); assert.match(h.headers['content-disposition'], /^attachment; filename="smartreports-.*-brand-kit\.html"$/);
    assert.equal(h.headers['cache-control'], 'no-store'); assert.match(h.headers['content-security-policy'], /default-src 'none'.*sandbox/); assert.equal(h.headers['x-content-type-options'], 'nosniff');
    assert.match(h.body.toString(), /Brand kit, detected from/);
    const j = await get(`/api/jobs/${id}/brand-kit.json`);
    assert.equal(j.status, 200); assert.match(j.headers['content-type'], /^application\/json/); assert.match(j.headers['content-disposition'], /-brand-kit\.json"$/);
    const kit = JSON.parse(j.body.toString()); assert.equal(kit.kind, 'brand-kit'); assert.ok(kit.colors.length >= 1); assert.ok(kit.fonts.includes('Inter'));
  });

  it('refuses another person and a made-up audit', async () => {
    assert.equal((await get(`/api/jobs/${id}/brand-kit.html`, 'someone-else')).status, 404);
    assert.equal((await get(`/api/jobs/${id}/brand-kit.json`, 'someone-else')).status, 404);
    assert.equal((await get(`/api/jobs/${'0'.repeat(32)}/brand-kit.html`)).status, 404);
    assert.equal((await get(`/api/jobs/${id}/brand-kit.pdf`)).status, 404);
  });
});
