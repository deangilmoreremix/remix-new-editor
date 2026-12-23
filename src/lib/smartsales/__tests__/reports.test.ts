import { describe, expect, it } from 'vitest';
import { buildPdf, compareSessions, csvCell, pdfSafe, recommend, sessionPdf, sessionsToCsv, transcriptToText, trendOf, type SessionRecord } from '../reports';
import { analyzeSession, type SessionTurn } from '../../../components/SmartSales/CoachingEngine';
import { LESSONS } from '../../../data/smartsales/lessons.js';

const dec = (b: Uint8Array) => Array.from(b).map((c) => String.fromCharCode(c)).join('');
const row = (id: string, t: number, overall: number, scores: SessionRecord['scores'] = {}): SessionRecord => ({ id, startedAt: t, overall, scores });

describe('PDF writer', () => {
  it('starts with %PDF- and ends with %%EOF and has a valid xref', () => {
    const text = dec(buildPdf({ title: 'T', sections: [{ heading: 'H', lines: ['hello (world) \\ back'] }] }));
    expect(text.startsWith('%PDF-1.4')).toBe(true);
    expect(text.trimEnd().endsWith('%%EOF')).toBe(true);
    const xrefPos = Number(/startxref\n(\d+)/.exec(text)![1]);
    expect(text.slice(xrefPos, xrefPos + 4)).toBe('xref');
    const entries = [...text.slice(xrefPos).matchAll(/(\d{10}) 00000 n /g)].map((m) => Number(m[1]));
    entries.forEach((off, i) => expect(text.slice(off, off + `${i + 1} 0 obj`.length)).toBe(`${i + 1} 0 obj`));
    expect(text).toContain('hello \\(world\\) \\\\ back');
  });
  it('paginates long content', () => {
    const lines = Array.from({ length: 200 }, (_, i) => `line ${i}`);
    const text = dec(buildPdf({ title: 'Long', sections: [{ lines }] }));
    expect(/\/Count (\d+)/.exec(text)![1]).not.toBe('1');
    expect(text).toContain('line 199');
  });
  it('replaces non-ASCII safely', () => {
    expect(pdfSafe('café “quoted” — ok')).toBe('caf? "quoted" - ok');
  });
  it('a session report is a real PDF containing the scores', () => {
    const turns: SessionTurn[] = [
      { speaker: 'customer', text: 'It is too expensive for us.', startMs: 0, endMs: 3000 },
      { speaker: 'rep', text: 'I understand. What do you spend today to win one patient? Can we schedule a call Tuesday?', startMs: 3500, endMs: 12000 },
    ];
    const report = analyzeSession({ turns, customerName: 'Dana' });
    const record: SessionRecord = { id: 's1', startedAt: Date.UTC(2026, 0, 5), overall: report.overall, scores: {}, industryName: 'Dentists', difficulty: 'medium', outcome: 'booked' };
    const text = dec(sessionPdf(record, report, turns));
    expect(text.startsWith('%PDF-')).toBe(true);
    expect(text).toContain(`Overall score: ${report.overall}/100`);
    expect(text).toContain(`Discovery questions: ${Math.round(report.metrics.discoveryQuestions.score as number)}/100`);
    expect(text).toContain('Dentists');
    expect(text).toContain('Transcript');
    expect(text).toContain('It is too expensive for us.');
  });
});

describe('CSV and transcript exports', () => {
  it('escapes cells and blocks spreadsheet formulas', () => {
    expect(csvCell('a,b')).toBe('"a,b"');
    expect(csvCell('say "hi"')).toBe('"say ""hi"""');
    expect(csvCell('=SUM(A1)')).toBe("'=SUM(A1)");
    expect(csvCell(null)).toBe('');
  });
  it('writes a header, one row per session and blank cells for n/a scores', () => {
    const csv = sessionsToCsv([{ ...row('a', Date.UTC(2026, 0, 1), 71, { wordsPerMinute: 88 }), industryName: 'Dentists, Inc', outcome: 'booked' }]);
    const [head, line] = csv.trim().split('\r\n');
    expect(head.startsWith('date,session_id,mode,industry,objection,difficulty,outcome,overall,wordsPerMinute')).toBe(true);
    expect(line).toContain('"Dentists, Inc"');
    expect(line.split(',').length).toBeGreaterThan(20);
    expect(line).toContain(',71,88,');
  });
  it('formats a transcript with timestamps', () => {
    const t = transcriptToText([{ speaker: 'rep', text: 'Hello', startMs: 65000, endMs: 66000 }, { speaker: 'customer', text: 'Hi', startMs: 67000, endMs: 68000 }], { title: 'Call', customer: 'Dana' });
    expect(t).toContain('[1:05] You: Hello');
    expect(t).toContain('[1:07] Dana: Hi');
  });
});

describe('trend, comparison and recommendations', () => {
  it('computes improvement and personal best', () => {
    const rows = [row('a', 1, 40), row('b', 2, 50), row('c', 3, 45), row('d', 4, 70), row('e', 5, 80), row('f', 6, 75)];
    const t = trendOf(rows);
    expect(t).toMatchObject({ first: 40, latest: 75, best: 80, bestSessionId: 'e', direction: 'up' });
    expect(t.delta).toBe(Math.round((75 + 80 + 70) / 3 - (40 + 50 + 45) / 3));
    expect(trendOf([]).direction).toBe('none');
    expect(trendOf([row('a', 1, 50)]).direction).toBe('none');
  });
  it('compares two sessions per metric', () => {
    const c = compareSessions(row('a', 1, 40, { fillerWords: 30, wordsPerMinute: 80 }), row('b', 2, 60, { fillerWords: 70 }));
    expect(c.overallDelta).toBe(20);
    expect(c.metrics.find((m) => m.id === 'fillerWords')).toMatchObject({ a: 30, b: 70, delta: 40 });
    expect(c.metrics.find((m) => m.id === 'wordsPerMinute')?.delta).toBeNull();
  });
  it('recommends lessons from the weakest metrics, deterministically, using real lesson ids', () => {
    const ids = new Set((LESSONS as Array<{ id: string; title: string }>).map((l) => l.id));
    const rows = [row('a', 2, 50, { objectionHandling: 20, discoveryQuestions: 40, fillerWords: 95 }), row('b', 1, 55, { objectionHandling: 30, discoveryQuestions: 60, fillerWords: 90 })];
    const title = (id: string) => (LESSONS as Array<{ id: string; title: string }>).find((l) => l.id === id)!.title;
    const r = recommend(rows, [], 3, title);
    expect(r.map((x) => x.metricId)).toEqual(['objectionHandling', 'discoveryQuestions']);
    expect(r[0].lessonId).toBe('l13');
    r.forEach((x) => expect(ids.has(x.lessonId)).toBe(true));
    expect(r).toEqual(recommend(rows, [], 3, title));
    expect(recommend([row('a', 1, 90, { fillerWords: 95 })])).toEqual([]);
  });
});
