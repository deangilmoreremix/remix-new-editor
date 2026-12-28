import assert from 'node:assert/strict';
import * as cheerio from 'cheerio';
import { after, before, describe, it } from 'node:test';
import { normalizeUrl, runAudit } from '../src/audit.mjs';
import { benchmark, compareSites, INDICATORS, pickCompetitors } from '../src/benchmark.mjs';
import { domain } from '../src/checks/domain.mjs';
import { experience, hasPageFor } from '../src/checks/experience.mjs';
import { links } from '../src/checks/links.mjs';
import { newsletterSignup, opportunities, videoTypes } from '../src/checks/opportunities.mjs';
import { goodSite, listen } from './fixture.mjs';

const NOW = Date.parse('2026-06-01T12:00:00Z');
const fakes = {
  now: () => NOW, allowPrivate: ['127.0.0.1'],
  probeTls: async () => ({ authorized: true, protocol: 'TLSv1.3', validTo: new Date(NOW + 90 * 86_400_000).toISOString(), issuer: 'Test CA' }),
  rdap: async () => null, resolver: { resolveMx: async () => [], resolveTxt: async () => [] },
};
const page = (url, html) => ({ url, status: 200, html, $: cheerio.load(html), headers: {} });
const siteOf = (pages, extra = {}) => ({ home: pages[0], pages, hint: {}, ...extra });
const text = (c) => c.findings.map((f) => `${f.severity}: ${f.text}`).join('\n');
const sev = (c, re) => (c.findings.find((x) => re.test(x.text)) || {}).severity;

describe('where each finding came from', () => {
  let s; let port; let report;
  before(async () => { ({ server: s, port } = await listen(goodSite)); report = await runAudit(`http://127.0.0.1:${port}/`, { ...fakes }); });
  after(() => s.close());
  it('stamps every finding with the time it was collected and where it was seen', () => {
    const all = report.categories.flatMap((c) => c.findings);
    assert.ok(all.length > 40);
    for (const x of all) { assert.ok(!Number.isNaN(Date.parse(x.collectedAt)), `${x.text} has no time`); assert.ok(typeof x.source === 'string' && x.source.length > 3, `${x.text} has no source`); }
    assert.ok(report.categories.find((c) => c.id === 'domain').findings.every((x) => /^DNS (and registration )?records for /.test(x.source)));
    assert.ok(report.categories.find((c) => c.id === 'seo').findings.every((x) => x.source.startsWith('http://127.0.0.1')));
  });
  it('carries the source and time onto the fix list', () => {
    assert.ok(report.priorityFixes.length > 0);
    for (const x of report.priorityFixes) { assert.ok(x.source); assert.ok(x.collectedAt); }
  });
  it('adds the two new categories, and the opportunity card is not scored', () => {
    const ids = report.categories.map((c) => c.id);
    assert.ok(ids.includes('experience') && ids.includes('opportunities'));
    assert.equal(report.categories.find((c) => c.id === 'opportunities').score, null);
    assert.equal(report.version, 5);
  });
});

describe('email records: no record is a finding, a failed lookup is not', () => {
  const base = { host: 'shop.test', now: () => NOW, rdap: async () => null };
  const dnsErr = (code) => Object.assign(new Error(code), code ? { code } : {});
  it('still scores a record that really is absent', async () => {
    const r = await domain({ ...base, resolver: { resolveMx: async () => [{ exchange: 'm.shop.test', priority: 1 }], resolveTxt: async () => { throw dnsErr('ENODATA'); } } });
    assert.equal(sev(r, /No SPF record/), 'fail'); assert.equal(sev(r, /No DMARC record/), 'fail');
    assert.deepEqual(r.data.unchecked, []);
  });
  it('does not score a lookup that timed out or was refused (the domain is unknown, not bad)', async () => {
    for (const code of ['ETIMEOUT', 'ESERVFAIL', 'ECONNREFUSED', undefined]) {
      const r = await domain({ ...base, resolver: { resolveMx: async () => { throw dnsErr(code); }, resolveTxt: async () => { throw dnsErr(code); } } });
      assert.equal(r.score, null, `code ${code}`); // nothing scored at all
      assert.deepEqual(r.data.unchecked, ['mail servers', 'SPF', 'DMARC']);
      assert.ok(r.findings.every((x) => x.severity === 'info'));
      assert.match(text(r), /could not be looked up because the DNS lookup did not answer/);
    }
  });
});

describe('broken links: only what really answered badly', () => {
  const ctxWith = (fetchImpl) => {
    const html = '<html><body><a href="https://slow.example/a">a</a><a href="https://gone.example/b">b</a><a href="https://down.example/c">c</a></body></html>';
    const home = page('https://site.test/', html);
    return { home, pages: [home], origin: 'https://site.test', host: 'site.test', fetch: fetchImpl, robots: null, linkLimit: 20 };
  };
  it('counts a timeout as "not verified", a missing host as broken, and says which', async () => {
    const r = await links(ctxWith(async (u) => {
      if (u.includes('slow.example')) throw Object.assign(new Error('t'), { code: 'TIMEOUT' });
      if (u.includes('gone.example')) throw Object.assign(new Error('d'), { code: 'DNS_FAILED' });
      if (u.includes('down.example')) throw new Error('weird');
      return { status: 404, text: '' };
    }));
    assert.deepEqual(r.data.broken.map((b) => b.url), ['https://gone.example/b']);
    assert.deepEqual(r.data.unverified.map((b) => b.reason).sort(), ['ERROR', 'TIMEOUT']);
    assert.match(text(r), /2 links did not answer in time/);
    assert.equal(r.findings.find((x) => /broken link found/.test(x.text)).severity, 'warn');
    assert.ok(r.findings.some((x) => /gone\.example/.test(x.text) && x.source === 'https://site.test/'), 'the detail line names the page it was found on');
  });
});

describe('navigation, trust and structure', () => {
  const home = `<html><head><title>Acme Plumbing in Austin</title></head><body><header><nav><a href="/services/boiler-repair">Boiler repair</a><a href="/services/drain-cleaning">Drain cleaning</a><a href="/contact">Contact</a></nav></header>
    <main><h1>Plumbers in Austin</h1><p>We fix <a href="/services/boiler-repair">boiler repair</a> jobs. <a href="/blog">click here</a> <a href="/blog/a">read more</a> <a href="/blog/b">more</a></p></main><footer><a href="/privacy">Privacy</a></footer></body></html>`;
  const boiler = '<html><head><title>Boiler repair</title></head><body><nav><a href="/">Home</a><a href="/contact">Contact</a></nav><main><h1>Boiler repair in Austin</h1><p>Text <a href="/services/drain-cleaning">drain cleaning</a> and <a href="/contact">contact us</a>.</p></main></body></html>';
  const orphan = '<html><head><title>Old news</title></head><body><main><h1>News</h1><p>No links here.</p></main></body></html>';
  const site = () => siteOf([page('https://acme.test/', home), page('https://acme.test/services/boiler-repair', boiler), page('https://acme.test/news', orphan)], {
    hint: { place: 'Austin, Texas' }, prior: (id) => (id === 'offerings' ? { services: ['Boiler repair', 'Drain cleaning', 'Water heater installation'] } : id === 'local' ? { address: '1 Main St, Austin, TX, 78701' } : {}),
  });
  it('reads the menu, trust signals, service and town pages and internal links', () => {
    const r = experience(site());
    assert.match(text(r), /pass: The menu has 3 links/);
    assert.match(text(r), /pass: The menu leads to a contact or booking page/);
    assert.match(text(r), /1 of the 2 inner pages read have no menu/);
    assert.match(text(r), /warn: An About page was not found among the links and text on the 3 pages read/);
    assert.equal(sev(r, /A privacy policy was not found/), undefined, 'the privacy link is in the footer');
    assert.equal(sev(r, /A street address was not found/), 'info');
    assert.deepEqual(r.data.serviceGaps, ['Water heater installation']);
    assert.match(text(r), /1 of the 3 services named on the site have no page of their own .*Water heater installation/);
    assert.equal(r.data.city, 'Austin');
    assert.match(text(r), /pass: (A page speaks to customers in Austin|The homepage title or main heading names Austin)/);
    assert.match(text(r), /3 of 6 links inside the page text say things like/);
    assert.match(text(r), /1 of 2 inner pages link to fewer than two other pages in their own text \(\/news\)/);
    assert.ok(r.findings.every((x) => x.source && /^https:\/\/acme\.test\//.test(x.source)));
  });
  it('says "no menu" plainly when none is in the served page, and never claims more than it read', () => {
    const r = experience(siteOf([page('https://bare.test/', '<html><body><h1>Hi</h1></body></html>')], { prior: () => ({}) }));
    assert.match(text(r), /warn: No menu links were found in the homepage the server sends/);
    assert.match(text(r), /JavaScript would not show here/);
    assert.match(text(r), /on the 1 page read/);
  });
  it('flags a named town with no page, title or heading for it', () => {
    const s2 = siteOf([page('https://x.test/', '<html><head><title>Plumbers</title></head><body><nav><a href="/a">A</a><a href="/b">B</a></nav><h1>Plumbing</h1></body></html>')], { hint: { place: 'Denver, Colorado' }, prior: () => ({}) });
    assert.match(text(experience(s2)), /warn: Nothing among the pages and links read names Denver/);
  });
  it('matches a service to a page by its words, with simple word endings', () => {
    const s = site();
    assert.equal(hasPageFor('Boiler repairs', s), true);
    assert.equal(hasPageFor('Drain cleaning', s), true);
    assert.equal(hasPageFor('Water heater installation', s), false);
    assert.equal(hasPageFor('', s), true);
  });
});

describe('marketing opportunities', () => {
  const baseData = (over = {}) => ({ content: { videos: { embeds: 0, files: 0, kinds: [] }, keywords: [{ word: 'plumbing' }, { word: 'boiler' }, { word: 'drains' }], blog: { posts: 4 } }, reputation: { quotes: 3 }, social: { profiles: [{ platform: 'Facebook' }, { platform: 'Instagram' }] }, conversion: { trackers: ['Meta Pixel'], forms: 1, ctaCount: 3, widgets: [] }, offerings: { services: ['Boiler repair'], products: [], offers: ['a free quote'] }, extras: { faqs: [{ question: 'Do you work weekends?' }] }, domain: {}, ...over });
  const ctx = { home: page('https://a.test/', '<html></html>'), pages: [page('https://a.test/', '<html><body></body></html>')] };
  it('classifies all ten video types with evidence, and separates what exists from what is only suggested', () => {
    const t = videoTypes(ctx, baseData());
    assert.deepEqual(t.map((x) => x.id), ['intro', 'product', 'service', 'offer', 'testimonial', 'faq', 'educational', 'short', 'ad', 'landing']);
    const by = Object.fromEntries(t.map((x) => [x.id, x]));
    assert.equal(by.product.status, 'not_applicable'); assert.match(by.product.evidence, /No products were detected/);
    assert.equal(by.service.status, 'opportunity'); assert.match(by.service.evidence, /1 service is named on the site \(“Boiler repair”\)/);
    assert.equal(by.offer.status, 'opportunity'); assert.match(by.offer.evidence, /a free quote/);
    assert.equal(by.testimonial.status, 'opportunity'); assert.match(by.testimonial.evidence, /3 customer quotes are on the site as text only/);
    assert.equal(by.faq.status, 'opportunity'); assert.match(by.faq.evidence, /Do you work weekends/);
    assert.match(by.short.evidence, /Facebook and Instagram/);
    assert.match(by.ad.evidence, /Meta Pixel/);
    assert.match(by.landing.evidence, /1 form and 3 calls to action/);
    for (const x of t.filter((y) => y.status === 'opportunity')) assert.ok(x.recommendation && x.evidence);
    for (const x of t.filter((y) => y.status !== 'opportunity')) assert.equal(x.recommendation, null);
  });
  it('recognises videos that are already there and invents no opportunity without evidence', () => {
    const t = videoTypes(ctx, baseData({ content: { videos: { embeds: 2, files: 0, kinds: ['explainer', 'testimonial', 'demo'] }, keywords: [], blog: { posts: 0 } }, reputation: {}, offerings: { services: [], products: ['Widget'], offers: [] }, extras: { faqs: [] } }));
    const by = Object.fromEntries(t.map((x) => [x.id, x]));
    assert.equal(by.intro.status, 'on_site'); assert.equal(by.testimonial.status, 'on_site'); assert.equal(by.product.status, 'on_site');
    assert.equal(by.service.status, 'not_applicable'); assert.equal(by.faq.status, 'not_applicable'); assert.equal(by.educational.status, 'not_applicable'); assert.equal(by.offer.status, 'not_applicable');
  });
  it('finds a newsletter signup form or link, and not a contact form', () => {
    const withForm = { pages: [page('https://a.test/', '<form><input type="email" name="email"><button>Subscribe to our newsletter</button></form>')] };
    assert.equal(newsletterSignup(withForm).kind, 'form');
    const contact = { pages: [page('https://a.test/', '<form><input type="email" name="email"><textarea></textarea><button>Send message</button></form>')] };
    assert.equal(newsletterSignup(contact), null);
    assert.equal(newsletterSignup({ pages: [page('https://a.test/', '<a href="/newsletter">x</a>')] }).kind, 'link');
  });
  it('reports email readiness without claiming anything about inbox placement, and passes lookup failures through', () => {
    const prior = (id) => (id === 'domain' ? { domain: 'a.test', mx: 1, spf: true, dmarc: 'none', dkimSelector: null, unchecked: ['DMARC'] } : {});
    const r = opportunities({ ...ctx, prior });
    assert.equal(r.score, null);
    assert.deepEqual(r.data.email.unchecked, ['DMARC']); assert.equal(r.data.email.dmarc, null);
    assert.match(text(r), /DMARC could not be looked up, so the email setup is only partly known/);
    const ok = opportunities({ ...ctx, prior: (id) => (id === 'domain' ? { domain: 'a.test', mx: 1, spf: true, dmarc: 'reject', unchecked: [] } : {}) });
    assert.match(text(ok), /say nothing about inbox placement or sender reputation/);
  });
});

describe('competitor comparison', () => {
  const comp = (name, website, distanceM = 100) => ({ name, website, distanceM });
  it('picks competitors with a website of their own, once each, never the audited site or a social page', () => {
    const norm = normalizeUrl; // the audit's own address check, so a bad address is skipped exactly as it would be for real
    const { picked, skipped } = pickCompetitors([
      comp('Mine', 'https://www.acme.test/'), comp('Alpha', 'https://alpha.test'), comp('Alpha 2', 'https://www.alpha.test/other'), comp('FB', 'https://facebook.com/bravo'), comp('Insta', 'https://www.instagram.com/x'),
      comp('Bad', 'ftp://nope.test'), comp('No site', ''), comp('Beta', 'beta.test'), comp('Gamma', 'https://gamma.test'), comp('Delta', 'https://delta.test'),
    ], 'acme.test', 3, norm);
    assert.deepEqual(picked.map((c) => c.host), ['alpha.test', 'beta.test', 'gamma.test']);
    assert.deepEqual(skipped.map((s) => s.name).sort(), ['Bad', 'FB', 'Insta']);
    assert.equal(pickCompetitors([], 'a.test').picked.length, 0);
  });
  const rep = (over = {}) => ({ categories: [
    { id: 'seo', score: over.seo ?? 70, data: {} }, { id: 'conversion', score: over.conversion ?? 60, data: { forms: over.forms ?? 1 } }, { id: 'offerings', score: null, data: {} },
    { id: 'content', score: 80, data: { videos: over.videos === undefined ? { embeds: 0, files: 0 } : over.videos, blog: { posts: over.posts ?? 0 } } }, { id: 'brand', score: 50, data: {} }, { id: 'reputation', score: 90, data: { quotes: over.quotes ?? 0 } },
  ] });
  it('compares only what both sides measured and never turns "not measured" into a zero', () => {
    const t = compareSites(rep(), [{ name: 'A', host: 'a.test', report: rep({ seo: 90, conversion: 40, videos: null }) }, { name: 'B', host: 'b.test', report: null }]);
    const by = Object.fromEntries(t.indicators.map((i) => [i.id, i]));
    assert.equal(by.seo.position, 'behind'); assert.equal(by.conversion.position, 'ahead');
    assert.equal(by.offerings.you.display, 'not measured'); assert.equal(by.offerings.position, null);
    assert.equal(by.video.competitors[0].value, null); assert.equal(by.video.competitors[0].display, 'not measured'); assert.equal(by.video.position, null);
    assert.equal(by.seo.measuredAgainst, 1);
    assert.deepEqual(t.ahead, ['Lead capture', 'Branding'].filter((x) => t.ahead.includes(x)).concat(t.ahead.filter((x) => !['Lead capture', 'Branding'].includes(x))));
    assert.ok(t.behind.includes('Search optimisation'));
    assert.equal(INDICATORS.length, 10);
  });
  const own = rep();
  const fp = { competitors: [comp('Alpha', 'https://alpha.test'), comp('Beta', 'https://beta.test'), comp('Gamma', 'https://gamma.test')] };
  const run = (over = {}) => benchmark({ own, footprint: fp, ownHost: 'acme.test', normalize: (u) => new URL(u).href, now: () => NOW, ...over });
  it('audits each competitor lightly and records which ones could not be read, and why', async () => {
    const seen = [];
    const r = await run({ lightAudit: async (u) => { seen.push(u); if (u.includes('beta')) throw Object.assign(new Error('x'), { code: 'DNS_FAILED' }); if (u.includes('gamma')) throw Object.assign(new Error('x'), { code: 'BLOCKED_ADDRESS' }); return rep({ seo: 95 }); } });
    assert.equal(r.status, 'compared'); assert.equal(seen.length, 3);
    assert.deepEqual(r.competitors.map((c) => [c.name, c.status]), [['Alpha', 'audited'], ['Beta', 'failed'], ['Gamma', 'failed']]);
    assert.match(r.competitors[1].error, /does not exist/); assert.match(r.competitors[2].error, /not a public website/);
    assert.ok(r.competitors.every((c) => c.source && c.collectedAt));
    assert.equal(r.indicators.find((i) => i.id === 'seo').position, 'behind');
    assert.match(r.notes.join(' '), /not compared/);
  });
  it('returns the finished ones when others are slow or time runs out (partial results)', async () => {
    const r = await run({ concurrency: 1, deadlineMs: 35, perSiteMs: 30, lightAudit: (u) => (u.includes('alpha') ? new Promise((res) => setTimeout(() => res(rep()), 10)) : new Promise(() => {})) });
    assert.equal(r.competitors[0].status, 'audited');
    assert.match(r.competitors[1].error, /took too long/);
    assert.match(r.competitors[2].error, /not enough time/);
  });
  it('says plainly when there is nothing to compare with', async () => {
    const none = await run({ footprint: { competitors: [] }, lightAudit: async () => rep() });
    assert.equal(none.status, 'none'); assert.match(none.reason, /No nearby businesses were found on OpenStreetMap/);
    const noSites = await run({ footprint: { competitors: [comp('A', ''), comp('B', 'https://facebook.com/b')] }, lightAudit: async () => rep() });
    assert.match(noSites.reason, /none of the nearby businesses found has a website/i);
    const allFail = await run({ lightAudit: async () => { throw new Error('x'); } });
    assert.equal(allFail.status, 'failed'); assert.match(allFail.reason, /could be read/);
  });
  it('measures the business as it was when the comparison started, so both sides are read the same way', async () => {
    const mine = rep({ seo: 80 });
    const promise = run({ own: mine, lightAudit: async () => { await new Promise((r) => setTimeout(r, 5)); return rep({ seo: 80 }); } });
    mine.categories.find((c) => c.id === 'seo').score = 10; // changed after the comparison began (the browser layer does this to accessibility)
    const r = await promise;
    const seo = r.indicators.find((i) => i.id === 'seo');
    assert.equal(seo.you.value, 80); assert.equal(seo.position, 'level');
  });
  it('stops starting new sites once cancelled', async () => {
    const ac = new AbortController(); ac.abort();
    const r = await run({ signal: ac.signal, lightAudit: async () => rep() });
    assert.ok(r.competitors.every((c) => c.status === 'skipped'));
  });
});

describe('in a whole audit', () => {
  let s; let port;
  before(async () => { ({ server: s, port } = await listen(goodSite)); });
  after(() => s.close());
  const api = (sites) => ({ json: async (url) => {
    const h = new URL(url).hostname;
    if (h === 'nominatim.openstreetmap.org') return [{ lat: '30.2672', lon: '-97.7431', display_name: '1 Main St, Austin, Texas, United States' }];
    if (h === 'overpass-api.de') return { elements: sites.map((w, i) => ({ type: 'node', lat: 30.27 + i / 100, lon: -97.74, tags: { name: `Rival ${i + 1}`, website: w } })) };
    return null;
  } });
  it('adds a comparison from light audits of nearby competitors (and the light audit is a real, smaller audit)', async () => {
    const calls = [];
    const r = await runAudit(`http://127.0.0.1:${port}/`, { ...fakes, publicApi: api(['https://rival-one.test', 'https://rival-two.test']), competitorAudit: async (u) => { calls.push(u); return u.includes('one') ? { categories: [{ id: 'seo', score: 99, data: {} }] } : (() => { throw Object.assign(new Error('x'), { code: 'TIMEOUT' }); })(); } });
    assert.deepEqual(calls.sort(), ['https://rival-one.test/', 'https://rival-two.test/']);
    assert.equal(r.comparison.status, 'compared');
    assert.deepEqual(r.comparison.competitors.map((c) => c.status), ['audited', 'failed']);
    const own = r.categories.find((c) => c.id === 'seo').score;
    assert.equal(r.comparison.indicators.find((i) => i.id === 'seo').position, own > 99 ? 'ahead' : own < 99 ? 'behind' : 'level');
    assert.equal(r.comparison.indicators.find((i) => i.id === 'seo').competitors[0].value, 99);
    assert.equal(JSON.stringify(r).includes('base64'), false);
  });
  it('can switch the comparison off, and does not run without public lookups', async () => {
    const off = await runAudit(`http://127.0.0.1:${port}/`, { ...fakes, publicApi: api(['https://rival-one.test']), competitors: false, competitorAudit: async () => { throw new Error('should not run'); } });
    assert.equal(off.comparison, null);
    const none = await runAudit(`http://127.0.0.1:${port}/`, { ...fakes, competitorAudit: async () => { throw new Error('should not run'); } });
    assert.equal(none.comparison, null);
  });
  it('a light audit reads three pages, runs only the page checks, and leaves out the profile, summary and comparison', async () => {
    const r = await runAudit(`http://127.0.0.1:${port}/`, { ...fakes, light: true, publicApi: api(['https://x.test']), competitors: 3 });
    assert.equal(r.light, true);
    assert.ok(r.pages.length <= 3);
    const ids = r.categories.map((c) => c.id);
    for (const id of ['seo', 'conversion', 'content', 'brand', 'accessibility']) assert.ok(ids.includes(id), id);
    for (const id of ['links', 'domain', 'security', 'footprint', 'experience', 'opportunities', 'performance']) assert.ok(!ids.includes(id), `${id} should not run in a light audit`);
    assert.equal(r.profile, undefined); assert.equal(r.summary, undefined); assert.equal(r.comparison, undefined);
  });
  it('a real competitor audit goes through the guarded fetcher: a private address in a map tag is refused, not fetched', async () => {
    const r = await runAudit(`http://127.0.0.1:${port}/`, { ...fakes, publicApi: api(['http://169.254.169.254/', 'http://10.0.0.5/', 'http://localhost/']) });
    assert.equal(r.comparison.status, 'failed');
    assert.equal(r.comparison.competitors.length, 2, 'a name with no dot is not a usable address');
    assert.ok(r.comparison.competitors.every((c) => c.status === 'failed' && /not a public website/.test(c.error)));
  });
});
