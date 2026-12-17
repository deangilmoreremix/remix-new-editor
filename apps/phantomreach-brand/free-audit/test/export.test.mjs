// Client deliverables: the ROI formula, the Word / PowerPoint / Excel files, the marked-up screenshots and the export route.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, describe, it } from 'node:test';
import ExcelJS from 'exceljs';
import JSZip from 'jszip';
import sharp from 'sharp';
import { runAudit } from '../src/audit.mjs';
import { annotate, MAX_MARKS, pickMarks } from '../src/annotate.mjs';
import { docxBuffer } from '../src/export/docx.mjs';
import { exportModel } from '../src/export/model.mjs';
import { pptxBuffer } from '../src/export/pptx.mjs';
import { xlsxBuffer } from '../src/export/xlsx.mjs';
import { createJobStore } from '../src/routes.mjs';
import '../src/ui/roi.js';
import { goodSite, listen } from './fixture.mjs';

const { roi, DEFAULTS } = globalThis.PhantomRoi;
const NOW = Date.parse('2026-06-01T12:00:00Z');
const fakes = {
  now: () => NOW, allowPrivate: ['127.0.0.1'], publicApi: false,
  probeTls: async () => ({ authorized: true, protocol: 'TLSv1.3', validTo: new Date(NOW + 90 * 86_400_000).toISOString(), issuer: 'Test CA' }),
  rdap: async () => null, resolver: { resolveMx: async () => [], resolveTxt: async () => [] },
};
const jpeg = (w, h, c = '#ffffff') => sharp({ create: { width: w, height: h, channels: 3, background: c } }).jpeg().toBuffer();
const zipText = async (buf, path) => (await JSZip.loadAsync(buf)).file(path).async('string');

describe('ROI estimate', () => {
  it('follows the formula and caps the enquiries at the number of visitors', () => {
    const r = roi({ visitors: 1000, conversionPct: 2, liftPct: 50, closePct: 20, saleValue: 400 });
    assert.equal(r.leadsNow, 20);
    assert.equal(r.leadsAfter, 30);
    assert.equal(r.extraLeads, 10);
    assert.equal(r.extraCustomers, 2);
    assert.equal(r.monthly, 800);
    assert.equal(r.yearly, 9600);
    assert.equal(roi({ visitors: 10, conversionPct: 90, liftPct: 500 }).leadsAfter, 10);
  });
  it('falls back to the defaults for rubbish and clamps what is out of range', () => {
    assert.deepEqual(roi({ visitors: 'abc' }).visitors, DEFAULTS.visitors);
    assert.equal(roi({ conversionPct: -5 }).conversionPct, 0);
    assert.equal(roi({ closePct: 400 }).closePct, 100);
    assert.equal(roi().monthly, roi(DEFAULTS).monthly);
    assert.ok(Number.isFinite(roi({ visitors: Infinity, saleValue: NaN }).yearly));
  });
});

describe('marked-up screenshots', () => {
  it('keeps marks inside the picture, drops overlaps, keeps reading order and caps the count', () => {
    const marks = [
      { kind: 'tap', label: 'b', x: 300, y: 50, w: 40, h: 20 }, { kind: 'tap', label: 'a', x: 10, y: 10, w: 40, h: 20 },
      { kind: 'tap', label: 'dup', x: 12, y: 12, w: 40, h: 20 }, { kind: 'bogus', label: 'x', x: 0, y: 0, w: 50, h: 50 },
      { kind: 'text', label: 'wide', x: -20, y: 5, w: 5000, h: 30 }, { kind: 'alt', label: 'nan', x: NaN, y: 0, w: 10, h: 10 }, null,
    ];
    const kept = pickMarks(marks, 400, 300);
    assert.deepEqual(kept.map((m) => m.label), ['wide', 'a', 'b']);
    assert.ok(kept.every((m) => m.x >= 0 && m.y >= 0 && m.x + m.w <= 400 && m.y + m.h <= 300));
    const many = Array.from({ length: 40 }, (_, i) => ({ kind: 'tap', label: String(i), x: (i % 10) * 38, y: Math.floor(i / 10) * 60, w: 30, h: 30 }));
    assert.equal(pickMarks(many, 400, 300).length, MAX_MARKS);
  });
  it('draws a box and a numbered badge onto the picture, and says what each number means', async () => {
    const base = await jpeg(400, 300);
    const out = await annotate(base, [{ kind: 'tap', label: 'Too small to tap <b>', x: 100, y: 100, w: 80, h: 40 }]);
    assert.equal(out.items.length, 1);
    assert.deepEqual({ n: out.items[0].n, kind: out.items[0].kind }, { n: 1, kind: 'tap' });
    assert.ok(!/[<>]/.test(out.items[0].label));
    const meta = await sharp(out.buffer).metadata();
    assert.deepEqual([meta.width, meta.height, meta.format], [400, 300, 'jpeg']);
    const px = async (b, x, y) => (await sharp(b).extract({ left: x, top: y, width: 1, height: 1 }).raw().toBuffer());
    const edge = await px(out.buffer, 140, 100); // on the box outline: red, not white
    assert.ok(edge[0] > 180 && edge[1] < 160, `expected red at the box edge, got ${[...edge]}`);
    const away = await px(out.buffer, 300, 250);
    assert.ok(away[0] > 240 && away[1] > 240 && away[2] > 240);
  });
  it('returns nothing when there is nothing to mark, and refuses a broken picture quietly', async () => {
    assert.equal(await annotate(await jpeg(100, 100), []), null);
    await assert.rejects(() => annotate(Buffer.from('not an image'), [{ kind: 'tap', label: 'x', x: 1, y: 1, w: 20, h: 20 }]));
  });
});

describe('the audit saves the marked-up pictures', () => {
  let site; let port;
  before(async () => { ({ server: site, port } = await listen(goodSite)); });
  after(() => site.close());
  it('adds annotated-*-fold.jpg and a key per side when the browser found problems, and still works when it did not', async () => {
    const desk = await jpeg(1366, 768); const phone = await jpeg(390, 844);
    const browser = async () => ({
      errors: {}, lighthouse: [], lighthouseErrors: [],
      desktop: { finalUrl: 'http://x/', shots: [{ name: 'desktop-fold.jpg', label: 'Desktop', width: 1366, buffer: desk }], metrics: { words: 300, height: 900, requests: 5, bytes: 1000, failed: 0, consoleErrors: [], status: 200 }, axe: null, marks: [{ kind: 'contrast', label: 'Text is hard to read against its background', x: 50, y: 60, w: 200, h: 30 }] },
      mobile: { finalUrl: 'http://x/', shots: [{ name: 'mobile-fold.jpg', label: 'Phone', width: 390, buffer: phone }], metrics: { words: 300, height: 900, requests: 5, bytes: 1000, failed: 0, consoleErrors: [], status: 200, hasViewportMeta: true, tapTargets: 5, smallTapTargets: 2, tinyText: 0 }, axe: null, marks: [] },
    });
    const saved = new Map();
    const r = await runAudit(`http://127.0.0.1:${port}/`, { ...fakes, browser, saveAsset: async (n, b) => { saved.set(n, b); return true; } });
    assert.ok(saved.has('annotated-desktop-fold.jpg'));
    assert.ok(!saved.has('annotated-mobile-fold.jpg'));
    assert.deepEqual(r.annotations.desktop.map((x) => x.kind), ['contrast']);
    assert.equal(r.annotations.mobile, undefined);
    assert.ok(r.screenshots.some((s) => s.name === 'annotated-desktop-fold.jpg'));
  });
});

describe('Word, PowerPoint and Excel files', () => {
  let site; let port; let report; let images;
  before(async () => {
    ({ server: site, port } = await listen(goodSite));
    report = await runAudit(`http://127.0.0.1:${port}/`, fakes);
    report.categories.find((c) => c.id === 'footprint') || report.categories.push({ id: 'footprint', title: 'Public footprint', score: 80, grade: 'B', findings: [], data: { kind: 'plumbers', competitors: [{ name: 'Rival Pipes', distanceM: 1200, website: 'rival.example' }, { name: '=HYPERLINK("http://evil")', distanceM: 300, website: '' }] } });
    images = { 'desktop-fold.jpg': await jpeg(1366, 768, '#223344'), 'annotated-desktop-fold.jpg': await jpeg(1366, 768, '#334455'), 'mobile-fold.jpg': await jpeg(390, 844, '#443322') };
  });
  after(() => site.close());

  it('the shared model carries what every file needs and trims long text', () => {
    const m = exportModel({ ...report, summary: { ...report.summary, headline: 'x'.repeat(2000) } });
    assert.equal(m.host, report.host);
    assert.ok(m.headline.length <= 600);
    assert.ok(m.areas.every((a) => a.score !== null));
    assert.ok(m.checks.length >= 10);
    assert.equal(m.competitors.length, 2);
  });

  it('the Word file is a valid .docx with the score, the fix list and a picture', async () => {
    const buf = await docxBuffer(report, images);
    assert.equal(buf.subarray(0, 2).toString(), 'PK');
    const xml = await zipText(buf, 'word/document.xml');
    assert.ok(xml.includes(report.host));
    assert.ok(xml.includes('Fix these first'));
    assert.ok(xml.includes('Proposal outline'));
    assert.ok(xml.includes('Rival Pipes'));
    const files = Object.keys((await JSZip.loadAsync(buf)).files);
    assert.ok(files.some((f) => f.startsWith('word/media/')), 'the first-screen picture is embedded');
  });

  it('the PowerPoint file is a valid .pptx with a title slide and several more', async () => {
    const buf = await pptxBuffer(report, images);
    assert.equal(buf.subarray(0, 2).toString(), 'PK');
    const zip = await JSZip.loadAsync(buf);
    const slides = Object.keys(zip.files).filter((f) => /^ppt\/slides\/slide\d+\.xml$/.test(f));
    assert.ok(slides.length >= 5, `slides: ${slides.length}`);
    assert.ok((await zip.file('ppt/slides/slide1.xml').async('string')).includes(report.host));
    for (const f of slides) assert.ok(!(await zip.file(f).async('string')).includes('[object Object]'), `${f} has unrendered objects`);
    const all = (await Promise.all(slides.map((f) => zip.file(f).async('string')))).join(' ');
    assert.ok(all.includes('Fix these first') && all.includes(report.priorityFixes[0].categoryTitle), 'fix list text is on a slide');
    assert.ok(Object.keys(zip.files).some((f) => f.startsWith('ppt/media/')));
  });

  it('the Excel file has the sheets, keeps site text as text, and the ROI sheet is live formulas', async () => {
    const buf = await xlsxBuffer(report, { visitors: 2000, conversionPct: 3, liftPct: 10, closePct: 20, saleValue: 100 });
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buf);
    const names = wb.worksheets.map((w) => w.name);
    for (const n of ['Summary', 'Score by area', 'Fix these first', 'Every check', 'ROI estimate']) assert.ok(names.includes(n), `${n} in ${names}`);
    const comp = wb.worksheets.find((w) => w.name.startsWith('Nearby'));
    const cells = []; comp.eachRow((row) => row.eachCell((c) => cells.push(c.value)));
    assert.ok(cells.includes('=HYPERLINK("http://evil")'), 'a name that looks like a formula is stored as plain text');
    assert.ok(cells.every((v) => typeof v !== 'object' || v === null || !('formula' in v)));
    const ws = wb.getWorksheet('ROI estimate');
    assert.equal(ws.getCell('B3').value, 2000);
    assert.equal(ws.getCell('B9').value.formula, 'B3*B4/100');
    assert.equal(ws.getCell('B14').value.formula, 'B13*12');
    const expect = roi({ visitors: 2000, conversionPct: 3, liftPct: 10, closePct: 20, saleValue: 100 });
    assert.equal(ws.getCell('B13').value.result, expect.monthly);
    assert.equal(ws.getCell('B14').value.result, expect.yearly);
  });

  it('every file says so when the score is provisional, and says nothing extra when it is not', async () => {
    const partial = { ...report, partial: true, missing: [{ id: 'performance', title: 'Speed' }, { id: 'visual', title: 'Look and mobile' }] };
    const note = /Speed and Look and mobile could not be measured, so this score covers the other checks only\./;
    assert.match(exportModel(partial).provisionalNote, note);
    assert.equal(exportModel(report).provisionalNote, '');
    const word = await zipText(await docxBuffer(partial, {}), 'word/document.xml');
    assert.match(word, note);
    assert.ok(word.includes('(provisional)'));
    const deck = await JSZip.loadAsync(await pptxBuffer(partial, {}));
    const title = await deck.file('ppt/slides/slide1.xml').async('string');
    assert.match(title, note);
    assert.ok(title.includes('(provisional)'), 'the grade on the title slide is labelled');
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(await xlsxBuffer(partial));
    const cells = []; wb.getWorksheet('Summary').eachRow((row) => row.eachCell((c) => cells.push(String(c.value))));
    assert.ok(cells.some((v) => note.test(v)), 'the workbook summary carries the note');
    assert.ok(cells.some((v) => /\(provisional\)$/.test(v)), 'and labels the grade');
    // A fully measured report carries no qualification in any file.
    assert.doesNotMatch(await zipText(await docxBuffer(report, {}), 'word/document.xml'), /provisional|could not be measured, so this score/);
    assert.doesNotMatch(await (await JSZip.loadAsync(await pptxBuffer(report, {}))).file('ppt/slides/slide1.xml').async('string'), /provisional/);
  });

  it('files still build for a report with no screenshots, no summary text and no competitors', async () => {
    const bare = { ...report, categories: report.categories.filter((c) => c.id !== 'footprint'), screenshots: [], summary: undefined, priorityFixes: [] };
    for (const f of [() => docxBuffer(bare, {}), () => pptxBuffer(bare, {}), () => xlsxBuffer(bare)]) assert.equal((await f()).subarray(0, 2).toString(), 'PK');
  });
});

describe('the export route on the job store', () => {
  let site; let port; let dir; let store; let report;
  before(async () => {
    ({ server: site, port } = await listen(goodSite));
    dir = mkdtempSync(join(tmpdir(), 'pr-export-'));
    report = await runAudit(`http://127.0.0.1:${port}/`, fakes);
    store = createJobStore({ dir, run: async () => report, now: () => NOW });
  });
  after(() => { site.close(); rmSync(dir, { recursive: true, force: true }); });
  const finish = async (sub) => { const { id } = store.submit(sub, `http://127.0.0.1:${port}/`); for (let i = 0; i < 100 && store.get(sub, id).status !== 'done'; i++) await new Promise((r) => setTimeout(r, 20)); return id; };

  it('gives the owner each kind of file with a safe name, and nobody else', async () => {
    const id = await finish('user_a');
    for (const [kind, type] of [['docx', 'wordprocessingml'], ['pptx', 'presentationml'], ['xlsx', 'spreadsheetml']]) {
      const f = await store.exportFile('user_a', id, kind);
      assert.match(f.type, new RegExp(type));
      assert.match(f.name, /^phantom-reach-[a-z0-9.-]+\.(docx|pptx|xlsx)$/);
      assert.equal(f.buf.subarray(0, 2).toString(), 'PK');
    }
    assert.equal(await store.exportFile('user_b', id, 'docx'), null);
    assert.equal(await store.exportFile('user_a', id, 'exe'), null);
    assert.equal(await store.exportFile('user_a', '0'.repeat(32), 'docx'), null);
  });
});
