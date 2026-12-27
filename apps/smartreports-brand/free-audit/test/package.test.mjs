import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, describe, it } from 'node:test';
import JSZip from 'jszip';
import { runAudit } from '../src/audit.mjs';
import { createJobStore } from '../src/routes.mjs';
import { buildPackage } from '../src/package/content.mjs';
import { brandKit, cardSvg, esc, landingHtml, packageFiles, packageZip } from '../src/package/render.mjs';
import { goodSite, listen } from './fixture.mjs';

let server; let report;
before(async () => { const l = await listen(goodSite); server = l.server; report = await runAudit(`http://127.0.0.1:${l.port}/`, { allowPrivate: true }); });
after(() => server.close());

describe('marketing package content', () => {
  it('has the sizes the list asks for, and says which parts are findings and which are suggestions', () => {
    const p = buildPackage(report);
    assert.equal(p.social.length, 30); assert.equal(p.blog.length, 10); assert.equal(p.emails.followUps.length, 3); assert.equal(p.emails.nurture.length, 3);
    assert.ok(p.plans.d30.length && p.plans.d60.length && p.plans.d90.length);
    assert.equal(p.proposal.packages.length, 3);
    assert.ok(p.swot.strengths.length && p.swot.threats.length);
    assert.ok(p.evidence.every((e) => e.basis === 'finding'));
    assert.ok(p.social.every((s) => s.basis === 'recommendation') && p.blog.every((b) => b.basis === 'recommendation'));
    assert.equal(p.business.name, 'Acme Plumbing'); assert.equal(p.business.industry, 'plumber'); assert.match(p.business.place, /Austin/);
  });
  it('invents no figures: every number in the swot, plans and evidence comes from the report or from the ROI inputs', () => {
    const p = buildPackage(report);
    const allowed = new Set([String(Math.round(report.overall)), '30', '60', '90', '100', '10', '2', '3', '1', '5']);
    for (const s of report.categories) { if (s.score !== null) allowed.add(String(s.score)); }
    for (const n of [report.counts.fail, report.counts.warn, ((report.categories.find((c) => c.id === 'footprint') || { data: {} }).data.competitors || []).length]) allowed.add(String(n));
    // Numbers inside the audit's own fix wording (such as an image size it recommends) are the audit's, not ours.
    for (const f of report.priorityFixes) for (const m of `${f.text} ${f.fix || ''}`.match(/\d+/g) || []) allowed.add(m);
    // The plans now come from the recommendations, which quote the audit's own advice (such as "15 to 30 second clips"): numbers in that advice are the audit's too.
    const advice = report.categories.flatMap((c) => [...c.findings.map((f) => `${f.text} ${f.fix || ''}`), ...((c.data && c.data.videoTypes) || []).map((v) => `${v.evidence || ''} ${v.recommendation || ''}`)]);
    for (const t of advice) for (const m of t.match(/\d+/g) || []) allowed.add(m);
    const text = JSON.stringify([p.swot, p.plans, p.sales.elevator]);
    for (const m of text.match(/\d+/g) || []) assert.ok(allowed.has(m), `unexplained number ${m} in ${text.slice(Math.max(0, text.indexOf(m) - 60), text.indexOf(m) + 30)}`);
  });
  it('uses the ROI inputs it is given and labels the result an illustration', () => {
    const p = buildPackage(report, { visitors: 2000, conversionPct: 3, liftPct: 10, closePct: 50, saleValue: 100 });
    assert.equal(p.roi.inputs.visitors, 2000);
    assert.equal(Math.round(p.roi.monthly), 300);
    assert.match(p.roi.note, /not a promise/);
  });
  it('gives nothing for something that is not a report', () => { assert.equal(buildPackage(null), null); assert.equal(buildPackage({}), null); });
});

describe('marketing package files', () => {
  it('builds a zip with a readable Word proposal, CSVs, emails, pictures and a QR code', async () => {
    const z = await packageZip(report);
    assert.match(z.name, /^smartreports-127\.0\.0\.1/);
    const zip = await JSZip.loadAsync(z.buf);
    const names = Object.keys(zip.files).map((n) => n.replace(/^[^/]+\//, ''));
    for (const need of ['README.txt', 'package.json', 'proposal.docx', 'content-calendar.csv', 'blog-ideas.csv', 'video-scripts.md', 'sales-scripts.md', 'audit-page.html', 'brand-kit.svg', 'emails/outreach.html', 'emails/follow-up-1-day-3.txt', 'graphics/score-card-square.png', 'graphics/score-card-thumbnail.png', 'graphics/qr-website.png']) assert.ok(names.includes(need), `missing ${need}`);
    const root = Object.keys(zip.files)[0].split('/')[0];
    const docx = await JSZip.loadAsync(await zip.file(`${root}/proposal.docx`).async('nodebuffer'));
    assert.match(await docx.file('word/document.xml').async('string'), /Website and marketing proposal for Acme Plumbing/);
    const png = await zip.file(`${root}/graphics/score-card-square.png`).async('nodebuffer');
    assert.equal(png.subarray(1, 4).toString(), 'PNG');
    const csvText = await zip.file(`${root}/content-calendar.csv`).async('string');
    assert.equal(csvText.trim().split('\n').length, 31);
  });
  it('escapes a hostile business name in every format', async () => {
    const bad = structuredClone(report);
    bad.business = { ...bad.business, name: '<script>alert(1)</script>"&' };
    bad.categories.find((c) => c.id === 'local').data.name = bad.business.name;
    const { files, pkg } = await packageFiles(bad);
    assert.ok(!files['audit-page.html'].includes('<script>alert'));
    assert.ok(!files['emails/outreach.html'].includes('<script>alert'));
    assert.ok(!files['graphics/score-card-square.svg'].includes('<script>alert'));
    assert.ok(!files['brand-kit.svg'].includes('<script>alert'));
    assert.match(files['audit-page.html'], /&lt;script&gt;/);
    assert.ok(pkg.business.name.includes('<script>'), 'the data keeps the text; only the markup formats escape it');
  });
  it('stops a spreadsheet formula in the CSV from running', async () => {
    const bad = structuredClone(report);
    bad.categories.find((c) => c.id === 'local').data.name = '=HYPERLINK("http://x","y")';
    bad.business = { ...bad.business, name: '=HYPERLINK("http://x","y")' };
    const { files } = await packageFiles(bad);
    // Read the file back the way a spreadsheet does: split into fields, undo the quoting, and check no field would start a formula.
    const fields = (text) => { const out = []; let cur = ''; let q = false; for (let i = 0; i < text.length; i++) { const c = text[i]; if (q) { if (c === '"' && text[i + 1] === '"') { cur += '"'; i++; } else if (c === '"') q = false; else cur += c; } else if (c === '"') q = true; else if (c === ',' || c === '\n') { out.push(cur); cur = ''; } else cur += c; } out.push(cur); return out; };
    for (const name of Object.keys(files).filter((n) => n.endsWith('.csv'))) {
      for (const f of fields(files[name])) assert.ok(!/^[=+\-@\t]/.test(f), `${name} has a field that starts a formula: ${f.slice(0, 40)}`);
    }
    assert.ok(Object.values(files).some((t) => /HYPERLINK/.test(t)), 'the name still reaches the files as plain text, so the check above really covered it');
  });
  it('the landing page carries no script and no outside files', () => {
    const html = landingHtml(buildPackage(report));
    assert.ok(!/<script|src=|href=/i.test(html));
    assert.match(html, /default-src 'none'/);
  });
  it('picture cards only use colours that are valid hex and still draw with none', () => {
    const odd = structuredClone(report); odd.palette = [{ hex: 'red;" onload="x' }];
    const svg = cardSvg(buildPackage(odd), odd);
    assert.ok(!svg.includes('onload')); assert.match(svg, /#d9ff00/i);
    assert.match(brandKit(buildPackage(odd), odd).svg, /No brand colours/);
    assert.equal(esc('<&>"\''), '&lt;&amp;&gt;&quot;&#39;');
  });
});

describe('the package on the job store', () => {
  let dir; let store;
  before(() => { dir = mkdtempSync(join(tmpdir(), 'pr-package-')); store = createJobStore({ dir, run: async () => report, now: () => Date.parse('2026-06-01T12:00:00Z') }); });
  after(() => rmSync(dir, { recursive: true, force: true }));
  const finish = async (sub) => { const { id } = store.submit(sub, 'http://127.0.0.1:9/'); for (let i = 0; i < 100 && store.get(sub, id).status !== 'done'; i++) await new Promise((r) => setTimeout(r, 20)); return id; };
  it('gives the owner the JSON and the zip, and nobody else, and nothing for an unfinished audit', async () => {
    const id = await finish('user_a');
    const j = await store.packageFile('user_a', id, 'json', { visitors: 500 });
    assert.equal(j.pkg.roi.inputs.visitors, 500); assert.equal(j.counts.socialPosts, 30);
    const z = await store.packageFile('user_a', id, 'zip', {});
    assert.equal(z.type, 'application/zip'); assert.equal(z.buf.subarray(0, 2).toString(), 'PK'); assert.match(z.name, /^smartreports-[a-z0-9.-]+\.zip$/);
    assert.equal(await store.packageFile('user_b', id, 'json', {}), null);
    assert.equal(await store.packageFile('user_b', id, 'zip', {}), null);
    assert.equal(await store.packageFile('user_a', 'f'.repeat(32), 'json', {}), null);
  });
});

describe('plan lines are actions, not bare links', () => {
  it('takes the plans from the shared recommendations when the report has them', () => {
    const p = buildPackage(report);
    const r = report.recommendations.plan90;
    assert.equal(p.plans.d30.length, r.days1to30.length); assert.equal(p.plans.d90.length, r.days61to90.length);
    assert.ok(r.days1to30.every((t) => p.plans.d30.some((l) => l.startsWith(t.task.slice(0, 40)))), 'every 30-day task appears in the package');
    assert.ok(!p.plans.d30.some((l) => /https?:\/\//.test(l)));
  });
  it('turns a fix that is only a link into the finding itself', () => {
    const odd = structuredClone(report);
    delete odd.recommendations; // the plans come from the recommendations when there are any; this exercises the older path for reports without them
    odd.priorityFixes = [{ categoryTitle: 'Accessibility', categoryId: 'accessibility', text: 'Buttons must have discernible text.', fix: 'See https://dequeuniversity.com/rules/axe/4.14/button-name', impact: 'high' }, ...odd.priorityFixes.slice(0, 2)];
    const p = buildPackage(odd);
    assert.match(p.plans.d30[0], /^Accessibility: Sort out: Buttons must have discernible text\./);
    assert.ok(!p.plans.d30.some((l) => /https?:\/\//.test(l)));
    assert.equal(p.evidence[0].fix, '');
    assert.ok(!p.emails.nurture[1].body.includes('http'));
  });
});
