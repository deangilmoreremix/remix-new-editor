import { METRIC_IDS, METRIC_LABELS, type CoachingReport, type MetricId, type SessionTurn } from '../../../components/SmartSales/CoachingEngine';
import { formatTime } from '../../../components/SmartSales/CoachingEngine';
import { buildPdf, type PdfDoc } from './pdf';

/** What the dashboard knows about one finished practice call. */
export interface SessionRecord {
  id: string;
  startedAt: number;
  mode?: string;
  industryId?: string;
  industryName?: string;
  objectionId?: string;
  difficulty?: string;
  lessonId?: string;
  businessName?: string;
  customerName?: string;
  outcome?: string;
  overall: number;
  scores: Partial<Record<MetricId, number>>;
  hasRecording?: boolean;
}

/** Spreadsheet formula guard: a cell that starts with = + - @ is prefixed so Excel/Sheets never run it. */
export function csvCell(v: unknown): string {
  let s = v == null ? '' : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function sessionsToCsv(rows: SessionRecord[]): string {
  const head = ['date', 'session_id', 'mode', 'industry', 'objection', 'difficulty', 'outcome', 'overall', ...METRIC_IDS];
  const lines = [head.map(csvCell).join(',')];
  for (const r of rows) {
    lines.push([
      new Date(r.startedAt).toISOString(), r.id, r.mode || 'free', r.industryName || r.industryId || '', r.objectionId || '', r.difficulty || '', r.outcome || '', r.overall,
      ...METRIC_IDS.map((id) => (r.scores[id] == null ? '' : r.scores[id])),
    ].map(csvCell).join(','));
  }
  return `${lines.join('\r\n')}\r\n`;
}

export function transcriptToText(turns: SessionTurn[], header?: { title?: string; startedAt?: number; customer?: string }): string {
  const out: string[] = [];
  if (header?.title) out.push(header.title);
  if (header?.startedAt) out.push(`Date: ${new Date(header.startedAt).toLocaleString()}`);
  if (header?.customer) out.push(`Customer: ${header.customer}`);
  if (out.length) out.push('');
  for (const t of turns) out.push(`[${formatTime(t.startMs)}] ${t.speaker === 'rep' ? 'You' : header?.customer || 'Customer'}: ${t.text}`);
  return `${out.join('\n')}\n`;
}

export function sessionPdf(record: SessionRecord, report: CoachingReport, turns: SessionTurn[] = []): Uint8Array {
  const doc: PdfDoc = {
    title: 'SmartSales AI practice report',
    subtitle: [
      new Date(record.startedAt).toLocaleString(),
      record.industryName || record.industryId ? `Industry: ${record.industryName || record.industryId}` : '',
      record.difficulty ? `Difficulty: ${record.difficulty}` : '',
      record.outcome ? `Outcome: ${record.outcome}` : '',
    ].filter(Boolean).join('   |   '),
    sections: [
      { heading: `Overall score: ${report.overall}/100`, lines: [`Call length ${formatTime(report.durationMs)}. ${report.repWords} words spoken by you.`] },
      {
        heading: 'Scores by skill',
        bars: METRIC_IDS.filter((id) => report.metrics[id].score != null).map((id) => ({ label: METRIC_LABELS[id], value: report.metrics[id].score as number, note: report.metrics[id].basis })),
      },
      { heading: 'What went well', lines: report.strengths.length ? report.strengths.map((s) => `- ${s}`) : ['- Keep practising to build strengths.'] },
      { heading: 'Work on next', lines: report.improvements.length ? report.improvements.map((s) => `- ${s}`) : ['- No weak areas this time.'] },
      { heading: 'Evidence', lines: METRIC_IDS.filter((id) => report.metrics[id].evidence.length).slice(0, 10).map((id) => `${METRIC_LABELS[id]}: ${report.metrics[id].evidence.slice(0, 2).map((e) => `"${e.quote}" (${formatTime(e.atMs)})`).join('; ')}`) },
      ...(turns.length ? [{ heading: 'Transcript', lines: turns.map((t) => `[${formatTime(t.startMs)}] ${t.speaker === 'rep' ? 'You' : 'Customer'}: ${t.text}`) }] : []),
    ],
    footer: 'Measured = counted from the transcript. Estimated = keyword heuristic.',
  };
  return buildPdf(doc);
}
