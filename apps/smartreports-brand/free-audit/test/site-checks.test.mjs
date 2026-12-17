import assert from 'node:assert/strict';
import * as cheerio from 'cheerio';
import { describe, it } from 'node:test';
import { structured } from '../src/checks/structured.mjs';
import { offerings } from '../src/checks/offerings.mjs';
import { technology } from '../src/checks/technology.mjs';

const NOW = Date.parse('2026-12-17T12:00:00Z');
/** A crawled page as the checks see it. */
const page = (url, html, headers = {}, extra = {}) => ({ url, status: 200, html, $: cheerio.load(html), headers, bytes: html.length, ms: 20, ...extra });
const ctxOf = (pages) => ({ home: pages[0], pages, host: new URL(pages[0].url).hostname, now: () => NOW });
const ld = (o) => `<script type="application/ld+json">${JSON.stringify(o)}</script>`;
const doc = (body, head = '') => `<!doctype html><html lang="en"><head><title>T</title>${head}</head><body>${body}</body></html>`;
const sev = (r, s) => r.findings.filter((f) => f.severity === s).map((f) => f.text);

describe('structured data check', () => {
  it('passes a complete LocalBusiness and names the markup found', async () => {
    const biz = { '@context': 'https://schema.org', '@type': 'Plumber', name: 'Acme', address: { '@type': 'PostalAddress', streetAddress: '1 Main' }, telephone: '+1 512 555 0100', url: 'https://acme.example', openingHours: 'Mo-Fr 08:00-17:00', geo: { latitude: 1, longitude: 2 }, image: 'x.jpg', priceRange: '$$', sameAs: ['https://facebook.com/acme'], aggregateRating: { ratingValue: 5 } };
    const r = await structured(ctxOf([page('https://acme.example/', doc('<h1>Acme</h1>', ld(biz)))]));
    assert.ok(r.findings.some((f) => f.severity === 'pass' && /Plumber/.test(f.text)));
    assert.ok(r.findings.some((f) => f.severity === 'pass' && /has all the recommended properties/.test(f.text)));
    assert.equal(r.score, 100);
    assert.deepEqual(r.data.types[0].missing, []);
  });

  it('lists exactly the properties a thin LocalBusiness block lacks', async () => {
    const r = await structured(ctxOf([page('https://acme.example/', doc('x', ld({ '@context': 'https://schema.org', '@type': 'LocalBusiness', name: 'Acme', telephone: '+1' })))]));
    const warn = sev(r, 'warn').find((t) => /LocalBusiness markup is missing/.test(t));
    assert.ok(warn && /address/.test(warn) && /openingHoursSpecification/.test(warn) && !/telephone/.test(warn), warn);
    assert.ok(r.data.types[0].missing.includes('address'));
  });

  it('finds the types inside @graph and reads microdata', async () => {
    const graph = { '@context': 'https://schema.org', '@graph': [{ '@type': 'WebSite', name: 'A' }, { '@type': 'Organization', name: 'A', url: 'https://a.example', logo: 'l.png', sameAs: ['x'], telephone: '1' }] };
    const micro = '<div itemscope itemtype="https://schema.org/Product"><span itemprop="name">Widget</span></div>';
    const r = await structured(ctxOf([page('https://a.example/', doc(micro, ld(graph)))]));
    const names = r.data.types.map((t) => t.type);
    assert.ok(names.includes('Organization') && names.includes('WebSite') && names.includes('Product'), names.join());
    assert.equal(r.data.types.find((t) => t.type === 'Product').microdata, true);
  });

  it('reports broken JSON without choking and ignores an oversized block', async () => {
    const r = await structured(ctxOf([page('https://a.example/', doc('x', '<script type="application/ld+json">{"@type": "Organization", "name": "A",}</script>' + `<script type="application/ld+json">${'1'.repeat(500_000)}</script>`))]));
    assert.ok(sev(r, 'fail').some((t) => /could not be read because the JSON is broken/.test(t)));
    assert.equal(r.data.invalid, 1, 'the oversized block is not counted as broken');
  });

  it('says there was nothing to validate when a site has no markup, without scoring it', async () => {
    const r = await structured(ctxOf([page('https://a.example/', doc('<h1>Hi</h1>'))]));
    assert.equal(r.score, null); assert.ok(r.findings[0].severity === 'info' && /LocalBusiness or Organization/.test(r.findings[0].text));
  });

  it('suggests FAQ markup for question headings, and flags markup that does not describe the business', async () => {
    const qs = '<h3>What does it cost?</h3><h3>How long does it take?</h3><h3>Do you travel?</h3>';
    const r = await structured(ctxOf([page('https://a.example/', doc(qs, ld({ '@context': 'https://schema.org', '@type': 'WebSite', name: 'A' })))]));
    assert.ok(sev(r, 'info').some((t) => /FAQPage/.test(t)));
    assert.ok(sev(r, 'warn').some((t) => /none that describes the business/.test(t)));
  });

  it('never copies a property value into the report', async () => {
    const r = await structured(ctxOf([page('https://a.example/', doc('x', ld({ '@context': 'https://schema.org', '@type': 'LocalBusiness', name: '<img src=x onerror=alert(1)>', telephone: 'SECRET-VALUE-123' })))]));
    assert.ok(!JSON.stringify(r).includes('SECRET-VALUE-123') && !JSON.stringify(r).includes('onerror'));
  });
});

describe('services and offers check', () => {
  const site = (extra = '') => doc(`<nav><a href="/services/boiler-repair">Boiler repair</a><a href="/services/drain-cleaning">Drain cleaning</a></nav><h1>Acme</h1>${extra}`);

  it('counts service pages, finds prices and offers, and detects named services', async () => {
    const home = page('https://a.example/', site('<h2>Our services</h2><div><h3>Leak detection</h3><h3>Water heaters</h3></div><p>Free estimate on every job. 10% off for new customers. Drain cleaning from $89.</p>'));
    const r = await offerings(ctxOf([home, page('https://a.example/services/boiler-repair', doc('<h1>Boiler repair</h1>')), page('https://a.example/services/drain-cleaning', doc('<h1>Drain cleaning</h1>')), page('https://a.example/services/leaks', doc('<h1>Leaks</h1>'))]));
    assert.ok(sev(r, 'pass').some((t) => /3 service or product pages/.test(t)));
    assert.ok(sev(r, 'pass').some((t) => /Prices or pricing guidance/.test(t) && /\$89/.test(t)));
    assert.ok(sev(r, 'pass').some((t) => /free quote|discount/.test(t)));
    assert.ok(r.data.services.includes('Leak detection') && r.data.services.includes('Boiler repair'), r.data.services.join());
    assert.equal(r.data.servicePages.length, 3);
  });

  it('warns when no service pages, prices or offers exist', async () => {
    const r = await offerings(ctxOf([page('https://a.example/', doc('<h1>Welcome</h1><p>We are a company.</p>'))]));
    assert.ok(sev(r, 'warn').some((t) => /No prices/.test(t)) && sev(r, 'warn').some((t) => /No offer/.test(t)));
    assert.ok(r.findings.some((x) => /No dedicated service or product pages/.test(x.text)));
  });

  it('reads Service and Product names from structured data, and clips what a page says', async () => {
    const markup = ld({ '@context': 'https://schema.org', '@graph': [{ '@type': 'Service', name: 'Emergency plumbing' }, { '@type': 'Product', name: 'Water filter' }] });
    const r = await offerings(ctxOf([page('https://a.example/', doc('<h1>A</h1>', markup))]));
    assert.deepEqual(r.data.services, ['Emergency plumbing']); assert.deepEqual(r.data.products, ['Water filter']);
    const long = await offerings(ctxOf([page('https://a.example/', doc('<h1>A</h1>', ld({ '@type': 'Service', name: 'x'.repeat(200) })))]));
    assert.deepEqual(long.data.services, [], 'a name that is too long to be a service name is dropped');
  });

  it('is not fooled by navigation words', async () => {
    const r = await offerings(ctxOf([page('https://a.example/', doc('<nav><a href="/services/contact">Contact</a><a href="/services/x">Learn more</a></nav>'))]));
    assert.deepEqual(r.data.services, []);
  });
});

describe('technology check', () => {
  it('names the platform, libraries and host from markers the site publishes', async () => {
    const html = doc('<script src="/wp-content/themes/x/app.js"></script><script src="https://cdnjs.cloudflare.com/ajax/libs/jquery/1.12.4/jquery.min.js"></script>', '<meta name="generator" content="WordPress 6.4">');
    const r = await technology(ctxOf([page('https://a.example/', html, { server: 'cloudflare', 'cf-ray': 'abc', 'content-encoding': 'br' }, { bytes: 50_000 })]));
    assert.equal(r.data.platform, 'WordPress'); assert.ok(r.data.frameworks.includes('jQuery')); assert.deepEqual(r.data.hosting, ['Cloudflare']);
    assert.ok(sev(r, 'warn').some((t) => /jQuery 1\.12\.4/.test(t)), 'jQuery 1.x is end of life');
    assert.ok(sev(r, 'pass').some((t) => /compressed \(br\)/.test(t)));
  });

  it('flags an uncompressed homepage and does not call React a separate stack under Next.js', async () => {
    const html = doc('<script src="/_next/static/chunks/a.js"></script><div data-reactroot></div>');
    const r = await technology(ctxOf([page('https://a.example/', html, { server: 'nginx' }, { bytes: 90_000 })]));
    assert.ok(sev(r, 'warn').some((t) => /uncompressed/.test(t)));
    assert.deepEqual(r.data.frameworks, ['Next.js']);
  });

  it('says "not recognised" instead of guessing, and does not warn about libraries it did not see', async () => {
    const r = await technology(ctxOf([page('https://a.example/', doc('<p>Hello</p>'), { server: 'Apache/2.4' }, { bytes: 500 })]));
    assert.equal(r.data.platform, null);
    assert.ok(r.findings.some((f) => /not recognised/.test(f.text)));
    assert.deepEqual(r.data.eol, []);
  });
});

import { content, duplicates, feedDates, publishing } from '../src/checks/content.mjs';
import { conversion } from '../src/checks/conversion.mjs';
import { links } from '../src/checks/links.mjs';
import { local } from '../src/checks/local.mjs';
import { reputation } from '../src/checks/reputation.mjs';
import { social } from '../src/checks/social.mjs';
import { security } from '../src/checks/security.mjs';
import { seo } from '../src/checks/seo.mjs';

const words = (n, seed = 'alpha') => Array.from({ length: n }, (_, i) => `${seed}${i % 97}`).join(' ');

describe('duplicate content', () => {
  const p = (path, title, desc, body) => page(`https://a.example${path}`, `<!doctype html><html><head><title>${title}</title><meta name="description" content="${desc}"></head><body><main><p>${body}</p></main></body></html>`);
  it('finds shared titles and descriptions', () => {
    const d = duplicates([p('/', 'Acme', 'Plumbing in Austin', words(80, 'x')), p('/a', 'Acme', 'Plumbing in Austin', words(80, 'y')), p('/b', 'Other', 'Heating repair', words(80, 'z'))]);
    assert.equal(d.titles[0].count, 2); assert.equal(d.descriptions[0].count, 2); assert.deepEqual(d.near, []);
  });
  it('finds pages whose text is almost the same and ignores genuinely different ones', () => {
    const body = words(120, 'service');
    const d = duplicates([p('/london', 'London', 'a', body), p('/paris', 'Paris', 'b', `${body} extra`), p('/about', 'About', 'c', words(120, 'story'))]);
    assert.equal(d.near.length, 1); assert.ok(d.near[0].similarity >= 0.9);
  });
  it('is reported by the content check with a plain fix', async () => {
    const mk = (path) => page(`https://a.example${path}`, `<!doctype html><html><head><title>Same title</title></head><body><main><p>${words(160, 'same')}</p></main></body></html>`);
    const r = await content({ ...ctxOf([mk('/'), mk('/a')]), fetch: async () => ({ status: 404, text: '' }) });
    assert.ok(sev(r, 'warn').some((t) => /used on more than one page/.test(t)) && sev(r, 'warn').some((t) => /almost identical text/.test(t)));
  });
});

describe('pages that answered with an error or a refusal', () => {
  // A challenge or refusal page (403, 429, 503) is HTML, but it is not the business's content: nothing on it may be measured as theirs.
  const home = page('https://a.example/', '<!doctype html><html lang="en"><head><title>A fairly good title for a site</title></head><body><main><h1>Acme</h1><img src="/a.png" alt="Pipe repair"><img src="/b.png" alt="Boiler"><p>We repair pipes.</p></main></body></html>');
  const refused = page('https://a.example/blocked', `<!doctype html><html><head><title>Just a moment</title><script type="application/ld+json">{"@context":"https://schema.org","@type":"Product","name":"Challenge"}</script></head><body>
    ${'<img src="/x.png">'.repeat(10)}<iframe src="https://www.youtube.com/embed/abc"></iframe><a href="/c">Watch the video</a>
    <blockquote>Absolutely brilliant, the best service we have ever had from any company in town.</blockquote>
    <a href="https://www.facebook.com/challengeprofile">Facebook</a><a href="https://elsewhere.example/gone">Elsewhere</a><p>Call +1 512 555 0188 or write help@challenge-host.com</p></body></html>`, {}, { status: 403 });
  const ctx = { ...ctxOf([home, refused]), robots: { status: 200, text: '', rules: {} }, sitemap: { status: 200, urls: ['https://a.example/'] }, fetch: async () => ({ status: 404, text: '' }) };
  const text = (r) => r.findings.map((x) => x.text).join(' | ');

  it('does not count its images or structured data in the SEO check', () => {
    const r = seo(ctx);
    assert.ok(sev(r, 'pass').some((t) => /Nearly every image has alt text \(2 of 2\)/.test(t)), text(r));
    assert.ok(!/no alt text/.test(text(r)));
    assert.ok(sev(r, 'warn').some((t) => /No structured data/.test(t)), 'the Product markup on the refusal page is not the site\'s');
    assert.deepEqual(r.data.structuredData, []);
  });
  it('does not count its video, reviews, social links or contact details', async () => {
    const c = await content(ctx);
    assert.ok(sev(c, 'warn').some((t) => /No video anywhere/.test(t)), text(c));
    assert.equal(reputation(ctx), null, 'a testimonial on the refusal page is not the business\'s');
    const s = social(ctx);
    assert.ok(!/facebook/i.test(JSON.stringify(s.data.profiles)), JSON.stringify(s.data.profiles));
    const l = local(ctx);
    assert.deepEqual(l.data.phones, []); assert.deepEqual(l.data.emails, []);
  });
  it('does not check the links found on it, but still reports the page itself as failed', async () => {
    const asked = [];
    const r = await links({ ...ctx, fetch: async (u) => { asked.push(u); return { status: 200 }; }, linkLimit: 45 });
    assert.ok(!asked.some((u) => /elsewhere\.example/.test(u)), `probed: ${asked}`);
    assert.ok(r.data.broken.some((b) => /\/blocked$/.test(b.url)) || /blocked/.test(text(r)) || r.data.blocked, 'the refused page is still accounted for');
  });
  it('still measures a readable page', () => {
    const ok = page('https://a.example/about', '<!doctype html><html><body><img src="/n.png"><img src="/m.png"></body></html>');
    const r = seo({ ...ctxOf([home, ok]), robots: ctx.robots, sitemap: ctx.sitemap });
    assert.ok(sev(r, 'fail').some((t) => /2 of 4 images have no alt text/.test(t)) || sev(r, 'warn').some((t) => /2 of 4 images have no alt text/.test(t)), text(r));
  });
});

describe('calls to action', () => {
  const home = (body) => page('https://a.example/', `<!doctype html><html><head><title>A</title></head><body>${body}</body></html>`);
  it('counts every call-to-action button, so the same label repeated down the page is not reported as one', () => {
    const r = conversion(ctxOf([home('<header><a href="/c">Get a quote</a></header><main><p>Text</p><a href="/c">Get a quote</a></main><footer><a href="/c">Get a quote</a></footer>')]));
    assert.ok(sev(r, 'pass').some((t) => /A clear call to action, repeated 3 times.*Get a quote/.test(t)), r.findings.map((x) => x.text).join(' | '));
    assert.ok(!sev(r, 'warn').some((t) => /Only one call to action/.test(t)));
    assert.deepEqual(r.data.ctas, ['Get a quote'], 'the label is listed once');
    assert.equal(r.data.ctaCount, 3);
  });
  it('still warns about a single call to action, and fails when there is none', () => {
    const one = conversion(ctxOf([home('<main><a href="/c">Get a quote</a></main>')]));
    assert.ok(sev(one, 'warn').some((t) => /Only one call to action/.test(t)));
    const none = conversion(ctxOf([home('<main><p>Hello</p></main>')]));
    assert.ok(sev(none, 'fail').some((t) => /No clear call to action/.test(t)));
  });
  it('lists different labels together', () => {
    const r = conversion(ctxOf([home('<a href="/c">Get a quote</a><a href="/b">Book a call</a>')]));
    assert.ok(sev(r, 'pass').some((t) => /Clear calls to action on the homepage \(“Get a quote”, “Book a call”\)/.test(t)), r.findings.map((x) => x.text).join(' | '));
  });
});

describe('publishing cadence', () => {
  const day = 86_400_000;
  it('counts posts in the last 90 days and the typical gap', () => {
    const c = publishing([NOW - 5 * day, NOW - 35 * day, NOW - 65 * day, NOW - 400 * day], NOW);
    assert.deepEqual(c, { total: 4, last90: 3, medianGapDays: 30 });
  });
  it('reads one date per feed entry, so an Atom entry with both a published and an updated date is one post', () => {
    const iso = (d) => new Date(NOW - d * day).toISOString();
    const atom = `<feed xmlns="http://www.w3.org/2005/Atom">${[7, 14, 21].map((d) => `<entry><title>Post ${d}</title><published>${iso(d)}</published><updated>${iso(d)}</updated></entry>`).join('')}</feed>`;
    const dates = feedDates(cheerio.load(atom, { xmlMode: true }));
    assert.equal(dates.length, 3, 'three entries, not six dates');
    assert.deepEqual(publishing(dates, NOW), { total: 3, last90: 3, medianGapDays: 7 });
    // A later edit must not make an old post look new: the published date wins over updated.
    const edited = `<feed><entry><published>${iso(400)}</published><updated>${iso(1)}</updated></entry></feed>`;
    assert.deepEqual(feedDates(cheerio.load(edited, { xmlMode: true })), [NOW - 400 * day].map((t) => Math.round(t / 1000) * 1000));
    // Updated is the fallback only when there is no published date; RSS items use pubDate; an entry with no date is skipped.
    const mixed = `<feed><entry><updated>${iso(3)}</updated></entry><entry><title>No date</title></entry></feed>`;
    assert.equal(feedDates(cheerio.load(mixed, { xmlMode: true })).length, 1);
    const rss = `<rss><channel><item><pubDate>${new Date(NOW - 5 * day).toUTCString()}</pubDate></item></channel></rss>`;
    assert.equal(feedDates(cheerio.load(rss, { xmlMode: true })).length, 1);
  });
  it('ignores dates in the future and handles one or no posts', () => {
    assert.equal(publishing([], NOW), null);
    assert.deepEqual(publishing([NOW - 2 * day], NOW), { total: 1, last90: 1, medianGapDays: null });
    assert.equal(publishing([NOW + 400 * day], NOW), null);
  });
  it('warns in the content check when the feed has been silent for three months', async () => {
    const feed = `<rss><channel>${[200, 230, 260, 290].map((d) => `<item><pubDate>${new Date(NOW - d * day).toUTCString()}</pubDate></item>`).join('')}</channel></rss>`;
    const home = page('https://a.example/', `<!doctype html><html><head><title>A</title><link rel="alternate" type="application/rss+xml" href="/feed"></head><body><p>${words(200)}</p></body></html>`);
    const r = await content({ ...ctxOf([home]), fetch: async () => ({ status: 200, text: feed }) });
    assert.ok(sev(r, 'warn').some((t) => /Nothing was published in the last three months/.test(t)), JSON.stringify(sev(r, 'warn')));
    assert.equal(r.data.blog.cadence.total, 4);
  });
});

describe('video opportunities', () => {
  const withVideo = (inner) => page('https://a.example/', `<!doctype html><html><head><title>A</title></head><body><p>${words(200)}</p>${inner}</body></html>`);
  const run = (home, others = []) => content({ ...ctxOf([home, ...others]), fetch: async () => ({ status: 404, text: '' }) });
  it('recognises the kind of video and names the kinds that are missing', async () => {
    const r = await run(withVideo('<iframe title="Customer testimonial: Sam" src="https://www.youtube.com/embed/abc"></iframe><a href="/v">Watch how it works</a>'));
    assert.deepEqual(r.data.videos.kinds, ['testimonial']); assert.equal(r.data.videos.home, 1); assert.equal(r.data.videos.cta, true);
    assert.ok(r.findings.some((x) => /no explainer .*no product or service demonstration/.test(x.text)));
  });
  it('flags a site whose only video is off the homepage', async () => {
    const other = page('https://a.example/about', '<!doctype html><html><body><p>about</p><iframe src="https://player.vimeo.com/video/1"></iframe></body></html>');
    const r = await run(withVideo(''), [other]);
    assert.ok(sev(r, 'warn').some((t) => /homepage, where most visitors start, has none/.test(t)));
  });
  it('lists the three formats when a site has no video at all', async () => {
    const r = await run(withVideo(''));
    assert.ok(r.findings.some((x) => x.severity === 'info' && /explainer, a demonstration of the main service and short customer testimonials/.test(x.text)));
  });
});

describe('hreflang', () => {
  const run = (links) => seo({ ...ctxOf([page('https://a.example/', `<!doctype html><html lang="en"><head><title>A fairly good title for a site</title>${links}</head><body><h1>A</h1></body></html>`)]), robots: { status: 200, text: '', rules: {} }, sitemap: { status: 200, urls: ['https://a.example/'] } });
  it('says nothing about hreflang when the site has none', () => assert.ok(!run('').findings.some((x) => /hreflang/i.test(x.text))));
  it('passes a complete set, and warns about bad codes, a missing self reference and a missing x-default', () => {
    assert.ok(run('<link rel="alternate" hreflang="en" href="https://a.example/"><link rel="alternate" hreflang="fr" href="https://a.example/fr"><link rel="alternate" hreflang="x-default" href="https://a.example/">').findings.some((x) => x.severity === 'pass' && /Language versions are declared correctly/.test(x.text)));
    assert.ok(run('<link rel="alternate" hreflang="english" href="https://a.example/"><link rel="alternate" hreflang="fr" href="https://a.example/fr">').findings.some((x) => x.severity === 'warn' && /not valid \(english\)/.test(x.text)));
    assert.ok(run('<link rel="alternate" hreflang="fr" href="https://a.example/fr"><link rel="alternate" hreflang="de" href="https://a.example/de">').findings.some((x) => x.severity === 'warn' && /does not include the page itself/.test(x.text)));
    assert.ok(run('<link rel="alternate" hreflang="en" href="https://a.example/"><link rel="alternate" hreflang="fr" href="https://a.example/fr">').findings.some((x) => x.severity === 'info' && /no x-default/.test(x.text)));
  });
});

describe('Mozilla Observatory in the security check', () => {
  const ctx = (pub) => ({ ...ctxOf([page('https://a.example/', '<!doctype html><html><head><title>A</title></head><body>x</body></html>', { 'content-type': 'text/html' })]), pub, probeTls: async () => ({ authorized: true, protocol: 'TLSv1.3', validTo: new Date(NOW + 90 * 86_400_000).toISOString() }), fetch: async () => ({ status: 301, headers: { location: 'https://a.example/' } }) });
  const pubWith = (grade) => ({ json: async () => ({ grade, score: 60, tests_passed: 6, tests_failed: 4, tests_quantity: 10 }) });
  it('reports the grade as pass, warn or fail', async () => {
    assert.ok((await security(ctx(pubWith('A+')))).findings.some((x) => x.severity === 'pass' && /HTTP Observatory grades.* A\+\. It passed 6 of 10/.test(x.text)));
    assert.ok((await security(ctx(pubWith('C')))).findings.some((x) => x.severity === 'warn' && /grades.* C\./.test(x.text)));
    assert.ok((await security(ctx(pubWith('F')))).findings.some((x) => x.severity === 'fail' && /grades.* F\./.test(x.text)));
  });
  it('leaves the audit unharmed when the service is down or lookups are off', async () => {
    const down = await security(ctx({ json: async () => { throw new Error('503'); } }));
    assert.ok(!down.findings.some((x) => /Observatory/.test(x.text)));
    assert.equal(down.data.observatory, null);
    assert.ok(!(await security(ctx(null))).findings.some((x) => /Observatory/.test(x.text)));
  });
});
