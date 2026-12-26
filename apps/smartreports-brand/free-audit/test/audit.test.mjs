import assert from 'node:assert/strict';
import http from 'node:http';
import { after, before, describe, it } from 'node:test';
import { gradeOf, normalizeUrl, runAudit } from '../src/audit.mjs';
import { domain } from '../src/checks/domain.mjs';
import { crawl, parseRobots, parseSitemap } from '../src/crawl.mjs';
import * as cheerio from 'cheerio';
import { flesch, pageText, pathAndQuery, topKeywords, wordsOf } from '../src/util.mjs';
import { bareSite, goodSite, listen } from './fixture.mjs';

const NOW = Date.parse('2026-06-01T12:00:00Z');
const fakes = {
  now: () => NOW,
  probeTls: async () => ({ authorized: true, protocol: 'TLSv1.3', validTo: new Date(NOW + 90 * 86_400_000).toISOString(), issuer: 'Test CA' }),
  rdap: async () => ({ registered: '2019-01-01T00:00:00Z', expires: new Date(NOW + 200 * 86_400_000).toISOString() }),
  resolver: {
    resolveMx: async () => [{ exchange: 'mail.test', priority: 10 }],
    resolveTxt: async (n) => (n === '_dmarc.127.0.0.1' ? [['v=DMARC1; p=reject']] : n === '127.0.0.1' ? [['v=spf1 include:_spf.test -all']] : n.startsWith('google._domainkey') ? [['v=DKIM1; k=rsa; p=abc']] : []),
  },
};
const find = (report, id) => report.categories.find((c) => c.id === id);
const texts = (report, id) => find(report, id).findings.map((f) => `${f.severity}: ${f.text}`).join('\n');

describe('crawl', () => {
  it('does not count a redirect alias of a page it already has as another page', async () => {
    const pageHtml = (title, links = '') => `<!doctype html><html><head><title>${title}</title></head><body><main><h1>${title}</h1>${links}</main></body></html>`;
    const { server, port } = await listen((p) => http.createServer((req, res) => {
      const path = new URL(req.url, `http://127.0.0.1:${p}`).pathname;
      const html = (b) => { res.writeHead(200, { 'content-type': 'text/html' }); res.end(b); };
      if (path === '/') return html(pageHtml('Home', '<a href="/index.html">Home again</a> <a href="/about">About</a> <a href="/about/">About, with a slash</a>'));
      if (path === '/index.html') { res.writeHead(302, { location: '/' }); return res.end(); }
      if (path === '/about') return html(pageHtml('About'));
      res.writeHead(404, { 'content-type': 'text/html' }); return res.end('<h1>Not found</h1>');
    }).listen(p, '127.0.0.1'));
    try {
      const site = await crawl(`http://127.0.0.1:${port}/`, { maxPages: 8, fetchOptions: { allowPrivate: ['127.0.0.1'] } });
      const urls = site.pages.map((x) => new URL(x.url).pathname);
      assert.equal(new Set(urls.map((u) => u.replace(/\/$/, '') || '/')).size, urls.length, `each page once: ${urls}`);
      assert.ok(urls.includes('/') && urls.includes('/about'), `the real pages are kept: ${urls}`);
      assert.ok(!urls.includes('/index.html'), 'the alias is not a page of its own');
    } finally { server.close(); }
  });
});

describe('normalizeUrl', () => {
  it('adds https and cleans the address', () => {
    assert.equal(normalizeUrl('example.com'), 'https://example.com/');
    assert.equal(normalizeUrl('  http://example.com/a#x '), 'http://example.com/a');
  });
  it('rejects things that are not websites', () => {
    for (const bad of ['', 'localhost', 'javascript:alert(1)', 'ftp://example.com', 'exa mple.com', 'x'.repeat(3000)]) assert.throws(() => normalizeUrl(bad), (e) => e.code === 'BAD_URL', bad);
  });
});

describe('crawl helpers', () => {
  it('parseRobots honours our group, wildcards and allow overrides', () => {
    const r = parseRobots('User-agent: *\nDisallow: /private\nDisallow: /*.pdf$\nAllow: /private/open\nSitemap: https://x.test/s.xml');
    assert.equal(r.allows('/'), true);
    assert.equal(r.allows('/private/data'), false);
    assert.equal(r.allows('/private/open'), true);
    assert.equal(r.allows('/a.pdf'), false);
    assert.deepEqual(r.sitemaps, ['https://x.test/s.xml']);
    assert.equal(parseRobots('User-agent: *\nDisallow: /').disallowAll, true);
    assert.equal(parseRobots('').allows('/anything'), true);
  });
  it('parseSitemap reads locations and spots an index', () => {
    assert.deepEqual(parseSitemap('<urlset><url><loc>https://a.test/x?a=1&amp;b=2</loc></url></urlset>').urls, ['https://a.test/x?a=1&b=2']);
    assert.equal(parseSitemap('<sitemapindex><sitemap><loc>https://a.test/s1.xml</loc></sitemap></sitemapindex>').isIndex, true);
  });
  it('text helpers behave', () => {
    assert.ok(flesch('The cat sat on the mat. The dog ran in the sun. We like to play all day long and then we go home to eat our food and sleep.') > 80);
    assert.equal(flesch('too short'), null);
    assert.equal(topKeywords('plumber austin plumber austin plumber the and boiler repair boiler repair').at(0).word.includes('plumber'), true);
  });
  it('gradeOf', () => { assert.deepEqual([95, 85, 75, 65, 10, null].map(gradeOf), ['A', 'B', 'C', 'D', 'F', '–']); });
});

describe('links to pages that refuse robots', () => {
  it('a crawled page that answers 403 is "could not be verified", not broken; a real 404 still is', async () => {
    const body = '<html><head><title>Refusal fixture</title></head><body><h1>Refusal fixture</h1><p>' + 'A page with enough words to read. '.repeat(20) + '</p><a href="/contact">Contact</a> <a href="/gone">Old page</a></body></html>';
    const { server, port } = await listen((p) => http.createServer((req, res) => {
      const path = new URL(req.url, `http://127.0.0.1:${p}`).pathname;
      if (path === '/') { res.writeHead(200, { 'content-type': 'text/html' }); return res.end(body); }
      if (path === '/contact') { res.writeHead(403, { 'content-type': 'text/html' }); return res.end('<h1>Forbidden</h1>'); }
      res.writeHead(404, { 'content-type': 'text/html' }); return res.end('<h1>Not found</h1>');
    }).listen(p, '127.0.0.1'));
    try {
      const r = await runAudit(`http://127.0.0.1:${port}/`, { ...fakes, allowPrivate: ['127.0.0.1'] });
      const l = find(r, 'links');
      const broken = l.data.broken.map((b) => new URL(b.url).pathname);
      assert.deepEqual(broken, ['/gone'], `broken: ${broken}`);
      assert.equal(l.data.blocked, 1);
      assert.match(texts(r, 'links'), /1 link refuse automated checks/);
      assert.doesNotMatch(texts(r, 'links'), /contact/);
    } finally { server.close(); }
  });
});

describe('email-domain checks read SPF and DMARC records exactly', () => {
  const run = async (spf, dmarc) => {
    const records = { 'shop.test': spf ? [[spf]] : [], '_dmarc.shop.test': dmarc ? [[dmarc]] : [] };
    const r = await domain({ host: 'shop.test', now: () => NOW, rdap: async () => null, resolver: { resolveMx: async () => [{ exchange: 'mail.shop.test', priority: 10 }], resolveTxt: async (n) => records[n] || [] } });
    return Object.fromEntries(['spf', 'dmarc'].map((k) => [k, r.findings.find((x) => (k === 'spf' ? /SPF/ : /DMARC/).test(x.text))]));
  };
  it('treats a bare "all" like "+all": everyone may send', async () => {
    for (const rec of ['v=spf1 all', 'v=spf1 include:_spf.test all', 'v=spf1 +all', 'v=spf1 ?all']) assert.equal((await run(rec, 'v=DMARC1; p=reject')).spf.severity, 'fail', rec);
    assert.equal((await run('v=spf1 include:_spf.test -all', 'v=DMARC1; p=reject')).spf.text, 'An SPF record is published (strict policy).');
    assert.equal((await run('v=spf1 include:_spf.test ~all', 'v=DMARC1; p=reject')).spf.text, 'An SPF record is published (soft policy).');
  });
  it('does not call a DMARC record without a valid p= tag "enforced"', async () => {
    for (const rec of ['v=DMARC1; rua=mailto:reports@shop.test', 'v=DMARC1; p=bogus', 'v=DMARC1; sp=reject', 'v=DMARC1; p=']) {
      const d = (await run('v=spf1 -all', rec)).dmarc;
      assert.equal(d.severity, 'warn', rec);
      assert.match(d.text, /no valid policy/);
    }
    const ok = await run('v=spf1 -all', 'v=DMARC1; rua=mailto:r@shop.test; p=REJECT');
    assert.match(ok.dmarc.text, /enforced \(p=reject\)/);
    assert.match((await run('v=spf1 -all', 'v=DMARC1; p=NONE')).dmarc.text, /monitor only/);
  });
});

describe('link checks honour robots.txt', () => {
  it('a linked page robots.txt forbids is never requested, and an allowed one still is', async () => {
    const body = '<html><head><title>Robots fixture</title></head><body><h1>Robots fixture</h1><p>' + 'A page with enough words to read. '.repeat(20) + '</p><a href="/private/area">Private</a> <a href="/open">Open</a></body></html>';
    const hits = [];
    const { server, port } = await listen((p) => http.createServer((req, res) => {
      const path = new URL(req.url, `http://127.0.0.1:${p}`).pathname;
      hits.push(`${req.method} ${path}`);
      if (path === '/robots.txt') { res.writeHead(200, { 'content-type': 'text/plain' }); return res.end('User-agent: *\nDisallow: /private'); }
      if (path === '/') { res.writeHead(200, { 'content-type': 'text/html' }); return res.end(body); }
      if (path === '/open') { res.writeHead(200, { 'content-type': 'text/html' }); return res.end('<h1>Open</h1>'); }
      res.writeHead(404, { 'content-type': 'text/html' }); return res.end('<h1>Not found</h1>');
    }).listen(p, '127.0.0.1'));
    try {
      const r = await runAudit(`http://127.0.0.1:${port}/`, { ...fakes, allowPrivate: ['127.0.0.1'] });
      assert.deepEqual(hits.filter((h) => h.includes('/private')), [], `requested: ${hits.join(', ')}`);
      assert.ok(hits.some((h) => h.endsWith('/open')), 'an allowed internal link is still checked');
      assert.deepEqual(find(r, 'links').data.broken, []);
    } finally { server.close(); }
  });
});

describe('robots.txt with the same user agent in several groups', () => {
  it('counts the rules of every "*" group together, so a later group cannot be forgotten', () => {
    const rules = parseRobots('User-agent: *\nDisallow: /private/\n\nUser-agent: *\nDisallow: /admin/\n\nUser-agent: *\nAllow: /admin/public/');
    assert.equal(rules.allows('/private/x'), false);
    assert.equal(rules.allows('/admin/'), false, 'the second group disallows /admin/');
    assert.equal(rules.allows('/admin/public/page'), true, 'longest match still wins across groups');
    assert.equal(rules.allows('/open'), true);
  });
  it('merges the groups that name us, and ignores the "*" groups when ours exist', () => {
    const rules = parseRobots('User-agent: *\nDisallow: /everyone/\n\nUser-agent: SmartReportsSiteAudit\nDisallow: /a/\n\nUser-agent: smartreports\nDisallow: /b/');
    assert.equal(rules.allows('/a/x'), false);
    assert.equal(rules.allows('/b/x'), false);
    assert.equal(rules.allows('/everyone/x'), true, 'a group that names us replaces the wildcard');
  });
  it('still reads consecutive User-agent lines as one group', () => {
    const rules = parseRobots('User-agent: googlebot\nUser-agent: *\nDisallow: /shared/');
    assert.equal(rules.allows('/shared/x'), false);
  });
});

describe('robots.txt rules that name a query string', () => {
  it('match the path with its query, so /catalog?sort=price is excluded by Disallow: /*?sort=', () => {
    const rules = parseRobots('User-agent: *\nDisallow: /*?sort=\nDisallow: /search?');
    assert.equal(rules.allows(pathAndQuery('https://a.example/catalog?sort=price')), false);
    assert.equal(rules.allows(pathAndQuery('https://a.example/search?q=pipes')), false);
    assert.equal(rules.allows(pathAndQuery('https://a.example/catalog')), true);
    assert.equal(rules.allows(pathAndQuery('https://a.example/catalog?page=2')), true);
    assert.equal(rules.allows('/catalog'), true, 'the path alone would have said yes');
  });
  it('are honoured by the crawl and by the link check: such a URL is never requested', async () => {
    const body = '<html><head><title>Query fixture</title></head><body><h1>Query fixture</h1><p>' + 'A page with enough words to read. '.repeat(20) + '</p><a href="/catalog?sort=price">Sorted</a> <a href="/catalog">Catalog</a></body></html>';
    const hits = [];
    const { server, port } = await listen((p) => http.createServer((req, res) => {
      hits.push(`${req.method} ${req.url}`);
      if (req.url === '/robots.txt') { res.writeHead(200, { 'content-type': 'text/plain' }); return res.end('User-agent: *\nDisallow: /*?sort='); }
      if (req.url === '/') { res.writeHead(200, { 'content-type': 'text/html' }); return res.end(body); }
      if (req.url === '/catalog') { res.writeHead(200, { 'content-type': 'text/html' }); return res.end('<h1>Catalog</h1><p>' + 'Things we sell. '.repeat(30) + '</p>'); }
      res.writeHead(404, { 'content-type': 'text/html' }); return res.end('<h1>Not found</h1>');
    }).listen(p, '127.0.0.1'));
    try {
      await runAudit(`http://127.0.0.1:${port}/`, { ...fakes, allowPrivate: ['127.0.0.1'] });
      assert.deepEqual(hits.filter((h) => h.includes('sort=')), [], `requested: ${hits.join(', ')}`);
      assert.ok(hits.some((h) => h.endsWith(' /catalog')), 'the allowed page is still fetched');
    } finally { server.close(); }
  });
});

describe('a page that refuses robots is counted once', () => {
  it('linked with and without a trailing slash, and also crawled, it is one blocked link', async () => {
    const body = '<html><head><title>Dedupe fixture</title></head><body><h1>Dedupe fixture</h1><p>' + 'A page with enough words to read. '.repeat(20) + '</p><a href="/members">Members</a> <a href="/members/">Members again</a> <a href="/members#top">Members top</a></body></html>';
    const { server, port } = await listen((p) => http.createServer((req, res) => {
      const path = new URL(req.url, `http://127.0.0.1:${p}`).pathname;
      if (path === '/') { res.writeHead(200, { 'content-type': 'text/html' }); return res.end(body); }
      res.writeHead(403, { 'content-type': 'text/html' }); return res.end('<h1>Forbidden</h1>');
    }).listen(p, '127.0.0.1'));
    try {
      const r = await runAudit(`http://127.0.0.1:${port}/`, { ...fakes, allowPrivate: ['127.0.0.1'] });
      const l = find(r, 'links');
      assert.equal(l.data.blocked, 1, `blocked: ${l.data.blocked}`);
      assert.match(texts(r, 'links'), /1 link refuse automated checks/);
      assert.deepEqual(l.data.broken, []);
    } finally { server.close(); }
  });
});

describe('pages that answered with an error are not measured as the site\'s content', () => {
  const homeBody = '<html><head><title>Plumbing in Springfield</title></head><body><h1>Plumbing in Springfield</h1><p>' + 'We repair pipes, fit boilers and clear drains across the town with fast friendly service. '.repeat(30) + '</p><a href="/contact">Contact</a> <a href="/blog/">Blog</a></body></html>';
  const run = async (errorStatus) => {
    const { server, port } = await listen((p) => http.createServer((req, res) => {
      const path = new URL(req.url, `http://127.0.0.1:${p}`).pathname;
      if (path === '/') { res.writeHead(200, { 'content-type': 'text/html' }); return res.end(homeBody); }
      if (errorStatus && path === '/contact') { res.writeHead(errorStatus, { 'content-type': 'text/html' }); return res.end('<html><body><h1>Forbidden</h1><form><input name="q"></form><a href="/blog/">blog</a></body></html>'); }
      res.writeHead(404, { 'content-type': 'text/html' }); return res.end('<h1>Not found</h1>');
    }).listen(p, '127.0.0.1'));
    try { return await runAudit(`http://127.0.0.1:${port}/`, { ...fakes, allowPrivate: ['127.0.0.1'] }); } finally { server.close(); }
  };

  it('a 403 or 429 contact page does not make healthy content look thin, add a form, or hide behind a score', async () => {
    const alone = await run(0);
    for (const status of [403, 429]) {
      const r = await run(status);
      const c = find(r, 'content');
      assert.equal(c.score, find(alone, 'content').score, `HTTP ${status}: the error page changed the content score`);
      assert.doesNotMatch(texts(r, 'content'), /fewer than 150 words/);
      assert.match(texts(r, 'content'), /\d+ pages? answered with an error or a refusal, so (its|their) text was left out/); // the fixture's /blog/ is a 404 too
      assert.equal(find(r, 'conversion').findings.some((x) => /A form is available/.test(x.text)), find(alone, 'conversion').findings.some((x) => /A form is available/.test(x.text)), 'a form on an error page is not the site\'s form');
    }
  });
});

describe('empty pages and minified markup are measured as what they are', () => {
  const homeBody = '<html><head><title>Plumbing in Springfield</title></head><body><h1>Plumbing in Springfield</h1><p>' + 'We repair pipes, fit boilers and clear drains across the town with fast friendly service. '.repeat(30) + '</p><a href="/contact">Contact us</a></body></html>';
  const run = async (contact) => {
    const { server, port } = await listen((p) => http.createServer((req, res) => {
      const path = new URL(req.url, `http://127.0.0.1:${p}`).pathname;
      if (path === '/') { res.writeHead(200, { 'content-type': 'text/html' }); return res.end(homeBody); }
      if (path === '/contact' && contact) return contact(res);
      res.writeHead(404, { 'content-type': 'text/html' }); return res.end('<h1>Not found</h1>');
    }).listen(p, '127.0.0.1'));
    try { return await runAudit(`http://127.0.0.1:${port}/`, { ...fakes, allowPrivate: ['127.0.0.1'] }); } finally { server.close(); }
  };

  it('a page that answers 200 with an empty HTML body counts as a page with no words, while a failed or non-HTML answer does not', async () => {
    const empty = await run((res) => { res.writeHead(200, { 'content-type': 'text/html' }); res.end(''); });
    assert.match(texts(empty, 'content'), /warn: 1 of 2 pages checked have fewer than 150 words/, texts(empty, 'content'));
    assert.doesNotMatch(texts(empty, 'content'), /Every page checked has a healthy amount of text/);
    const pdf = await run((res) => { res.writeHead(200, { 'content-type': 'application/pdf' }); res.end(''); });
    assert.doesNotMatch(texts(pdf, 'content'), /fewer than 150 words/, 'a file that is not HTML is not a thin page');
    const broken = await run((res) => { res.writeHead(500, { 'content-type': 'text/html' }); res.end(''); });
    assert.doesNotMatch(texts(broken, 'content'), /fewer than 150 words/, 'a failed request is not a thin page');
  });

  it('keeps the words of neighbouring blocks, list items, cells and line breaks apart', () => {
    const words = (html) => wordsOf(pageText(cheerio.load(`<html><body>${html}</body></html>`))).length;
    assert.equal(words('<h1>Our services</h1>' + '<ul>' + '<li>Plumbing</li>'.repeat(160) + '</ul>'), 162);
    assert.equal(words('<p>Call today</p><p>for a quote</p>'), 5);
    assert.equal(words('Open daily<br>Closed Sunday<br/>Call us'), 6);
    assert.equal(words('<table><tr><td>Boiler</td><td>Service</td></tr></table>'), 2);
    assert.equal(words('<p>Free <b>Plum</b>bing <em>quotes</em></p>'), 3, 'inline markup inside a word must not split it');
    assert.equal(pageText(cheerio.load('<body><p>a</p><script>var x</script><nav>menu</nav><p>b</p></body>')), 'a b');
  });
});

describe('a page that declares <base href> resolves its relative addresses against it', () => {
  const page = (inner, base = '<base href="/site/">') => `<html><head><title>Plumbing in Springfield</title>${base}</head><body><h1>Plumbing in Springfield</h1><p>${'We repair pipes, fit boilers and clear drains across the town with fast friendly service. '.repeat(30)}</p>${inner}</body></html>`;
  const serve = async (home) => {
    const hits = [];
    const { server, port } = await listen((p) => http.createServer((req, res) => {
      const path = new URL(req.url, `http://127.0.0.1:${p}`).pathname;
      hits.push(path);
      res.writeHead(path === '/' || path === '/site/' ? 200 : path === '/site/contact' ? 200 : 404, { 'content-type': 'text/html' });
      res.end(path === '/' ? home : path === '/site/contact' ? page('<p>Call us on any weekday.</p>') : '<h1>Not found</h1>');
    }).listen(p, '127.0.0.1'));
    return { server, port, hits };
  };

  it('does not report a working link as broken, and crawls the page the visitor would reach', async () => {
    const { server, port, hits } = await serve(page('<a href="contact">Contact us</a>'));
    try {
      const r = await runAudit(`http://127.0.0.1:${port}/`, { ...fakes, allowPrivate: ['127.0.0.1'] });
      assert.ok(r.pages.some((p) => p.url.endsWith('/site/contact') && p.status === 200), `crawled: ${r.pages.map((p) => p.url).join(', ')}`);
      assert.ok(!hits.includes('/contact'), 'the address without the base was requested');
      assert.doesNotMatch(texts(r, 'links'), /\/contact/);
    } finally { server.close(); }
  });

  it('still reports a link that is broken once the base is applied, and ignores a base that is not a web address', async () => {
    const { server, port } = await serve(page('<a href="gone">Gone</a>'));
    try {
      const r = await runAudit(`http://127.0.0.1:${port}/`, { ...fakes, allowPrivate: ['127.0.0.1'] });
      assert.match(texts(r, 'links'), /Internal link http:\/\/127\.0\.0\.1:\d+\/site\/gone answers 404/);
    } finally { server.close(); }
    const odd = await serve(page('<a href="/site/contact">Contact us</a>', '<base href="javascript:void(0)">'));
    try {
      const r = await runAudit(`http://127.0.0.1:${odd.port}/`, { ...fakes, allowPrivate: ['127.0.0.1'] });
      assert.ok(r.pages.some((p) => p.url.endsWith('/site/contact') && p.status === 200));
      assert.doesNotMatch(texts(r, 'links'), /answers (404|0)/);
    } finally { odd.server.close(); }
  });
});

describe('a reasonably built site', () => {
  let site; let report;
  before(async () => {
    const { server, port } = await listen(goodSite);
    site = server;
    const stages = [];
    report = await runAudit(`http://127.0.0.1:${port}/`, { ...fakes, allowPrivate: ['127.0.0.1'], onProgress: (s, f) => stages.push([s, f]) });
    report.stages = stages;
  });
  after(() => site.close());

  it('produces the whole report and survives JSON (no parsed pages leak out)', () => {
    assert.equal(report.categories.length, 17); // 15 checks plus navigation-and-trust and marketing opportunities
    assert.doesNotThrow(() => JSON.stringify(report));
    assert.ok(JSON.stringify(report).length < 250_000);
    assert.ok(report.overall >= 60 && report.overall <= 100, `overall ${report.overall}`);
    assert.match(report.grade, /[A-D]/);
    assert.ok(report.stages.length >= 10 && report.stages.every(([, f]) => f >= 0 && f <= 1));
  });
  it('crawls the homepage and key pages but not what robots.txt forbids', () => {
    const urls = report.pages.map((p) => new URL(p.url).pathname);
    assert.ok(urls.includes('/') && urls.includes('/about') && urls.includes('/contact'), urls.join());
    assert.ok(!urls.includes('/private'), 'robots.txt disallows /private');
    assert.ok(report.notes.some((n) => /robots/.test(n)));
  });
  it('seo: reads title, description, h1, schema, sitemap', () => {
    const t = texts(report, 'seo');
    assert.match(t, /pass: The homepage title is a good length/);
    assert.match(t, /pass: The meta description/);
    assert.match(t, /pass: The homepage has one clear h1/);
    assert.match(t, /pass: Structured data found \(Plumber/);
    assert.match(t, /pass: A sitemap is present/);
    assert.match(t, /pass: The page declares a mobile viewport/);
  });
  it('links: finds the dead page and the dead external link, not the working ones', () => {
    const l = find(report, 'links').data;
    const broken = l.broken.map((b) => new URL(b.url).pathname + new URL(b.url).hostname).join(' ');
    assert.match(broken, /\/missing/);
    assert.match(broken, /example\.invalid/);
    assert.ok(!/\/about/.test(broken));
    assert.match(texts(report, 'links'), /proper “not found” page/);
  });
  it('social, conversion, content, local and brand read what is there', () => {
    assert.deepEqual(find(report, 'social').data.profiles.map((p) => p.platform).sort(), ['Facebook', 'Instagram']);
    assert.match(texts(report, 'social'), /Open Graph tags are complete/);
    const c = find(report, 'conversion').data;
    assert.ok(c.trackers.includes('Google Analytics'));
    assert.ok(c.ctas.some((x) => /free quote/i.test(x)));
    assert.match(texts(report, 'conversion'), /tap-to-call/);
    assert.match(texts(report, 'conversion'), /social proof/);
    assert.match(texts(report, 'content'), /The site uses video/);
    assert.match(texts(report, 'content'), /blog is active/);
    const loc = find(report, 'local').data;
    assert.equal(loc.name, 'Acme Plumbing');
    assert.match(loc.address, /1 Main St, Austin/);
    assert.ok(loc.phones.length >= 1);
    assert.ok(find(report, 'brand').data.palette.some((p) => p.hex === '#0057b8'));
  });
  it('domain: mail authentication and registration use the injected lookups', () => {
    const t = texts(report, 'domain');
    assert.match(t, /pass: An SPF record/);
    assert.match(t, /pass: DMARC is enforced \(p=reject\)/);
    assert.match(t, /pass: A DKIM key/);
    assert.match(t, /registered for about 7 years/);
  });
  it('security: http is flagged, and the check does not crash without https', () => {
    assert.match(texts(report, 'security'), /fail: The site is served over plain http/);
    assert.match(texts(report, 'security'), /X-Content-Type-Options is set/);
  });
  it('accessibility ran axe-core without executing the page', () => {
    const a = find(report, 'accessibility');
    assert.ok(a.data.passes > 5, `passes ${a.data.passes}`);
    assert.ok(a.score >= 0 && a.score <= 100);
  });
  it('ranks the fixes, worst first, each saying what to do', () => {
    assert.ok(report.priorityFixes.length > 0);
    assert.ok(report.priorityFixes.every((x) => x.text && ['high', 'medium', 'low'].includes(x.impact)));
    assert.equal(report.priorityFixes[0].impact, 'high');
  });
});

describe('a bare shell of a site', () => {
  let site; let report;
  before(async () => {
    const { server, port } = await listen(bareSite);
    site = server;
    report = await runAudit(`http://127.0.0.1:${port}/`, { ...fakes, allowPrivate: ['127.0.0.1'], resolver: { resolveMx: async () => [], resolveTxt: async () => [] }, rdap: async () => null });
  });
  after(() => site.close());

  it('scores low and says why', () => {
    assert.ok(report.overall < 50, `overall ${report.overall}`);
    assert.equal(report.grade, 'F');
    const seo = texts(report, 'seo');
    assert.match(seo, /fail: The homepage has no title tag/);
    assert.match(seo, /fail: The homepage has no meta description/);
    assert.match(seo, /fail: The homepage has no main heading/);
    assert.match(seo, /seems to draw its content with JavaScript/);
    assert.match(texts(report, 'links'), /soft 404/);
    assert.match(texts(report, 'conversion'), /fail: No clear call to action/);
    assert.match(texts(report, 'content'), /No video/);
    assert.equal(find(report, 'content').data.videoOpportunity, true);
    assert.match(texts(report, 'security'), /announces its software/);
  });
  it('a failing probe cannot sink the audit', async () => {
    const { server, port } = await listen(goodSite);
    try {
      const r = await runAudit(`http://127.0.0.1:${port}/`, { ...fakes, allowPrivate: ['127.0.0.1'], resolver: { resolveMx: async () => { throw new Error('dns down'); }, resolveTxt: async () => { throw new Error('dns down'); } }, rdap: async () => { throw new Error('rdap down'); } });
      assert.equal(r.categories.length, 17);
      assert.ok(r.overall > 0);
    } finally { server.close(); }
  });
  it('refuses a private address typed by a user', async () => {
    await assert.rejects(runAudit('http://127.0.0.1:3001/'), (e) => e.code === 'BLOCKED_PORT');
    await assert.rejects(runAudit('http://169.254.169.254/'), (e) => e.code === 'BLOCKED_ADDRESS');
    await assert.rejects(runAudit('localhost'), (e) => e.code === 'BAD_URL');
  });
});
