import assert from 'node:assert/strict';
import http from 'node:http';
import { after, before, describe, it } from 'node:test';
import { runAudit } from '../src/audit.mjs';
import { listen } from './fixture.mjs';

const NOW = Date.parse('2026-06-01T12:00:00Z');
const fakes = { now: () => NOW, allowPrivate: ['127.0.0.1'], probeTls: async () => ({ authorized: true, protocol: 'TLSv1.3', validTo: new Date(NOW + 9e9).toISOString(), issuer: 'CA' }), rdap: async () => null, resolver: { resolveMx: async () => [], resolveTxt: async () => [] } };
const page = (body, head = '') => (port) => new Promise((res) => { const s = http.createServer((q, r) => { r.writeHead(q.url === '/' ? 200 : 404, { 'content-type': 'text/html' }); r.end(`<!doctype html><html lang="en"><head><title>Acme</title>${head}</head><body>${body}</body></html>`); }); s.listen(port, '127.0.0.1', () => res(s)); });
const rep = async (body, head) => { const s = await listen(page(body, head)); try { return (await runAudit(`http://127.0.0.1:${s.port}/`, fakes)).categories.find((c) => c.id === 'reputation'); } finally { s.server.close(); } };
const text = (c) => c.findings.map((f) => `${f.severity}: ${f.text}`).join('\n');

describe('customer voice', () => {
  it('scores positive testimonials as positive and shows the best two', async () => {
    const c = await rep(`<blockquote>Absolutely fantastic service, the plumber was friendly and fixed our leak the same day. Highly recommend!</blockquote>
      <div class="testimonial">Brilliant work, very professional and great value. We are delighted with the result.</div>
      <div class="review">Excellent team, quick and tidy. Wonderful experience from start to finish.</div>`);
    assert.equal(c.data.quotes, 3);
    assert.equal(c.data.positive, 3);
    assert.match(text(c), /pass: 3 customer quotes on the site: 3 read as clearly positive, 0 neutral, 0 negative/);
    assert.equal(c.data.examples.length, 2);
    assert.ok(c.score >= 90);
  });
  it('flags quotes that sound negative', async () => {
    const c = await rep(`<blockquote>Terrible experience, the engineer was rude and the repair failed again within a week. Awful.</blockquote><blockquote>Great price and quick service, really happy with the work.</blockquote>`);
    assert.equal(c.data.negative, 1);
    assert.match(text(c), /warn: 1 of the quotes read as negative/);
  });
  it('reads the rating the site claims in its structured data', async () => {
    const c = await rep('<p>hello</p>', `<script type="application/ld+json">{"@type":"LocalBusiness","aggregateRating":{"@type":"AggregateRating","ratingValue":"4.7","reviewCount":"128"}}</script>`);
    assert.deepEqual(c.data.rating, { value: 4.7, count: 128, best: 5 });
    assert.match(text(c), /pass: The site shows a rating of 4\.7 out of 5 from 128 reviews/);
  });
  it('ignores huge wrappers, duplicates and nonsense, and is absent when there is nothing to read', async () => {
    assert.ok(!(await rep('<p>No quotes here at all.</p>')));
    const wrap = `<div class="reviews">${'<p>x</p>'.repeat(200)}</div><blockquote>Short</blockquote>`;
    assert.ok(!(await rep(wrap)));
    const dup = '<blockquote>Great price and quick service, really happy with the work.</blockquote>'.repeat(4);
    assert.equal((await rep(dup)).data.quotes, 1);
    assert.ok(!(await rep('<p>x</p>', '<script type="application/ld+json">{not json</script>')));
  });
});
