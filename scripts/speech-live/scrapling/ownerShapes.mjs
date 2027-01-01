#!/usr/bin/env node
/**
 * SCR-002, second and third fixture shapes: the real Scrapling extractor (extract.py) reads four small local pages that publish their owner
 * in different layouts, and the result is written to docs/evidence/smart-speech/gap2/owner-shapes/extracted.json (the app-side check is
 * src/features/personalization/shared/personalization/__tests__/scraplingOwnerShapes.test.ts). Local server only, no live site.
 *   SCRAPLING_PY=<python with scrapling> node scripts/speech-live/scrapling/ownerShapes.mjs
 */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
const execFileA = promisify(execFile); // async: the local server lives in this process and must keep answering

const PY = process.env.SCRAPLING_PY || '/tmp/claude-0/s/371114032132/scratchpad/scrvenv/bin/python';
const ld = (o) => `<script type="application/ld+json">${JSON.stringify(o)}</script>`;
const page = (title, head, body = '') => `<!doctype html><html><head><meta charset="utf-8"><title>${title}</title>${head}</head><body><h1 class="biz">${title}</h1>${body}</body></html>`;
const PAGES = {
  // JSON-LD written as one @graph list
  graph: page('Harbor Plumbing', ld({ '@context': 'https://schema.org', '@graph': [
    { '@type': 'LocalBusiness', name: 'Harbor Plumbing', telephone: '555-0141' },
    { '@type': 'Person', name: 'Dana Ortiz', jobTitle: 'Owner' },
    { '@type': 'Person', name: 'Lee Park', jobTitle: 'Dispatcher' }] })),
  // people nested inside the business: founder and employee list; @type given as a list
  nested: page('Corner Bakery', ld({ '@context': 'https://schema.org', '@type': 'LocalBusiness', name: 'Corner Bakery',
    founder: { '@type': ['Person'], name: 'Hannah Weiss', jobTitle: 'Founder and head baker' },
    employee: [{ '@type': 'Person', name: 'Omar Haddad', jobTitle: 'Sous chef' }] })),
  // schema.org microdata in the page markup, no JSON-LD at all
  microdata: page('Pawsh Grooming', '', `<div itemscope itemtype="https://schema.org/Person"><span itemprop="name">Priya Raman</span> - <span itemprop="jobTitle">Owner and head groomer</span></div>
<div itemscope itemtype="https://schema.org/Person"><span itemprop="name">Tom Reyes</span> - <span itemprop="jobTitle">Groomer</span></div>`),
  // nobody named with a role: a Person without a job title, and a role-less microdata name
  none: page('Plain Cafe', ld({ '@context': 'https://schema.org', '@type': 'LocalBusiness', name: 'Plain Cafe', founder: { '@type': 'Person', name: 'No Role' } }), '<div itemscope itemtype="https://schema.org/Person"><span itemprop="name">Also No Role</span></div>'),
};
const server = http.createServer((req, res) => { const id = req.url.replace(/^\/|\/$/g, ''); if (!PAGES[id]) { res.writeHead(404); return res.end('no'); } res.writeHead(200, { 'Content-Type': 'text/html' }); res.end(PAGES[id]); });
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}`;
const out = {};
try {
  for (const id of Object.keys(PAGES)) {
    out[id] = JSON.parse((await execFileA(PY, [path.join(process.cwd(), 'scripts/speech-live/scrapling/extract.py'), `${base}/${id}/`], { encoding: 'utf8', env: { ...process.env, NO_PROXY: '127.0.0.1', no_proxy: '127.0.0.1' }, timeout: 60000 })).stdout);
    out[id].people?.forEach((p) => { p.source_url = p.source_url.replace(/:\d+\//, ':PORT/'); });
    console.log(id, JSON.stringify(out[id].people));
  }
} finally { server.close(); }
const dir = path.join(process.cwd(), 'docs/evidence/smart-speech/gap2/owner-shapes');
fs.mkdirSync(dir, { recursive: true });
fs.writeFileSync(path.join(dir, 'extracted.json'), JSON.stringify(out, null, 2));
