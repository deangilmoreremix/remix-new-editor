// Every finding names the page it was seen on and the moment that page was fetched, not one address and one time for the whole audit.
import assert from 'node:assert/strict';
import http from 'node:http';
import { after, before, describe, it } from 'node:test';
import { runAudit } from '../src/audit.mjs';
import { crawl } from '../src/crawl.mjs';
import { listen } from './fixture.mjs';

const text = (n) => 'We repair burst pipes, fix leaking taps and install new boilers for homes across Austin every single day of the week. '.repeat(n);
const doc = (title, body) => `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${title}</title><meta name="description" content="Friendly emergency plumbing in Austin, Texas, with repairs, boilers and leaks fixed on the same day, any hour."><meta name="viewport" content="width=device-width, initial-scale=1"></head><body><h1>${title}</h1>${body}</body></html>`;
const site = (port) => {
  const routes = {
    '/': doc('Acme Plumbing', `<p>${text(14)}</p><p><a href="/about">About</a> <a href="/contact">Contact</a></p>`),
    '/about': doc('About Acme', `<p>Short page.</p><img src="/x.png"><a href="/gone">Old page</a>`), // thin, an image without alt text, and a broken link
    '/contact': doc('Contact Acme', `<p>${text(14)}</p><form action="/send"><label for="n">Name</label><input id="n" name="n"><button>Send</button></form>`),
  };
  const server = http.createServer((req, res) => {
    const path = new URL(req.url, `http://127.0.0.1:${port}`).pathname;
    if (routes[path]) { res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); return res.end(req.method === 'HEAD' ? undefined : routes[path]); }
    if (path === '/robots.txt') { res.writeHead(200, { 'content-type': 'text/plain' }); return res.end('User-agent: *\nAllow: /\n'); }
    res.writeHead(404, { 'content-type': 'text/plain' }); res.end('not found');
  });
  return new Promise((resolve) => server.listen(port, '127.0.0.1', () => resolve(server)));
};
// A clock that moves one second on every look, so each fetch has its own time.
const clock = () => { let t = Date.parse('2026-06-01T12:00:00Z'); return () => { t += 1000; return t; }; };
const fakes = (now) => ({
  now, allowPrivate: ['127.0.0.1'],
  probeTls: async () => ({ authorized: true, protocol: 'TLSv1.3', validTo: new Date(Date.parse('2026-09-01T00:00:00Z')).toISOString(), issuer: 'Test CA' }),
  rdap: async () => null, resolver: { resolveMx: async () => [], resolveTxt: async () => [] },
});
const all = (r) => r.categories.flatMap((c) => c.findings.map((f) => ({ ...f, check: c.id })));
const has = (r, re) => all(r).filter((f) => re.test(f.text));

describe('per-finding provenance', () => {
  let srv; let port; let report; let pageTimes;
  before(async () => {
    const l = await listen(site); srv = l.server; port = l.port;
    const now = clock();
    report = await runAudit(`http://127.0.0.1:${port}/`, { ...fakes(now), publicApi: false });
    const c = await crawl(`http://127.0.0.1:${port}/`, { fetchOptions: { allowPrivate: ['127.0.0.1'] }, now: clock() });
    pageTimes = c;
  });
  after(() => srv.close());
  const url = (p) => `http://127.0.0.1:${port}${p}`;

  it('stamps every crawled page, robots.txt and the sitemap attempt with its own fetch time', () => {
    assert.ok(pageTimes.pages.length >= 3);
    const times = pageTimes.pages.map((p) => p.fetchedAt);
    assert.ok(times.every((t) => !Number.isNaN(Date.parse(t))), 'every page has a time');
    assert.equal(new Set(times).size, times.length, 'no two pages share one time');
    assert.equal(pageTimes.robots.url, url('/robots.txt')); assert.ok(pageTimes.robots.fetchedAt);
  });
  it('a thin page, a missing alt text and a form each cite the page they were found on, with that page’s time', () => {
    const thin = has(report, /pages checked have fewer than 150 words/)[0];
    assert.ok(thin, 'the thin-page finding exists'); assert.equal(thin.source, url('/about')); assert.match(thin.text, /\/about/);
    const alt = has(report, /images have no alt text|image.*no alt/i)[0];
    assert.ok(alt && alt.source === url('/about'), `alt cites ${alt && alt.source}`);
    const form = has(report, /A form is available/)[0];
    assert.ok(form && form.source === url('/contact'), `form cites ${form && form.source}`);
    for (const f of [thin, alt, form]) assert.ok(!Number.isNaN(Date.parse(f.collectedAt)));
    assert.notEqual(thin.collectedAt, form.collectedAt, 'different pages, different times');
  });
  it('findings about the homepage keep the homepage and the time it was fetched', () => {
    const title = has(report, /homepage title/)[0];
    assert.equal(title.source, url('/'));
    const homeTimes = new Set(all(report).filter((f) => f.source === url('/')).map((f) => f.collectedAt));
    assert.ok(homeTimes.size >= 1);
  });
  it('robots.txt cites its own file; a missing sitemap cites where it was looked for', () => {
    const robots = has(report, /robots\.txt is present/)[0]; assert.equal(robots.source, url('/robots.txt'));
    const map = has(report, /No XML sitemap/)[0]; assert.equal(map.source, url('/sitemap.xml'));
    assert.notEqual(robots.collectedAt, map.collectedAt, 'robots.txt and the sitemap were looked up at different moments');
  });
  it('a broken link cites the page it sits on and the moment it was tried, which is after that page was read', () => {
    const broken = has(report, /broken link/).find((f) => /found\.$/.test(f.text)); assert.ok(broken, 'a broken-link finding exists');
    assert.equal(broken.source, url('/about'));
    const detail = has(report, /answers 404/)[0]; assert.ok(detail && detail.source === url('/about'));
    const aboutRead = report.categories.flatMap((c) => c.findings).find((f) => f.source === url('/about') && /fewer than 150/.test(f.text));
    assert.ok(Date.parse(broken.collectedAt) > Date.parse(aboutRead.collectedAt), 'the link was tried after the page was fetched');
  });
  it('every finding has a source and a real time, and the times are not all the same', () => {
    const fs = all(report);
    for (const f of fs) { assert.ok(typeof f.source === 'string' && f.source.length > 3, `${f.check}: ${f.text}`); assert.ok(!Number.isNaN(Date.parse(f.collectedAt)), `${f.check}: ${f.text}`); }
    assert.ok(new Set(fs.map((f) => f.collectedAt)).size >= 4, 'the audit no longer uses one time for everything');
  });
  it('the priority fixes carry the same page and time as the finding they come from', () => {
    for (const x of report.priorityFixes) {
      const origin = all(report).find((f) => f.text === x.text);
      assert.ok(origin, x.text); assert.equal(x.source, origin.source); assert.equal(x.collectedAt, origin.collectedAt);
    }
  });
});
