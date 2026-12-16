import { METRIC_IDS, METRIC_LABELS, type MetricId } from '../../../components/SmartSales/CoachingEngine';
import type { SessionRecord } from './exports';

export interface Trend { first: number | null; latest: number | null; delta: number | null; direction: 'up' | 'down' | 'flat' | 'none'; best: number | null; bestSessionId: string | null; average: number | null }

/** Sessions in any order; trend is by date. */
export function trendOf(rows: SessionRecord[]): Trend {
  const sorted = [...rows].sort((a, b) => a.startedAt - b.startedAt);
  if (!sorted.length) return { first: null, latest: null, delta: null, direction: 'none', best: null, bestSessionId: null, average: null };
  const best = sorted.reduce((a, b) => (b.overall > a.overall ? b : a));
  const avg = Math.round(sorted.reduce((a, r) => a + r.overall, 0) / sorted.length);
  if (sorted.length < 2) return { first: sorted[0].overall, latest: sorted[0].overall, delta: null, direction: 'none', best: best.overall, bestSessionId: best.id, average: avg };
  const first = sorted[0].overall, latest = sorted[sorted.length - 1].overall;
  // Compare the average of the latest three calls with the first three so one lucky call does not read as a trend.
  const head = sorted.slice(0, Math.min(3, sorted.length)), tail = sorted.slice(-Math.min(3, sorted.length));
  const mean = (r: SessionRecord[]) => r.reduce((a, x) => a + x.overall, 0) / r.length;
  const delta = Math.round(mean(tail) - mean(head));
  return { first, latest, delta, direction: delta > 2 ? 'up' : delta < -2 ? 'down' : 'flat', best: best.overall, bestSessionId: best.id, average: avg };
}

export interface MetricCompare { id: MetricId; label: string; a: number | null; b: number | null; delta: number | null }
export function compareSessions(a: SessionRecord, b: SessionRecord): { overallDelta: number; metrics: MetricCompare[] } {
  return {
    overallDelta: b.overall - a.overall,
    metrics: METRIC_IDS.map((id) => ({ id, label: METRIC_LABELS[id], a: a.scores[id] ?? null, b: b.scores[id] ?? null, delta: a.scores[id] != null && b.scores[id] != null ? (b.scores[id] as number) - (a.scores[id] as number) : null })),
  };
}

/** Which academy modules train which weak metric. Ids are from src/data/smartsales/lessons.js. */
export const METRIC_LESSONS: Record<MetricId, string[]> = {
  wordsPerMinute: ['l04'], talkRatio: ['l07', 'l08'], interruptions: ['l07'], pauses: ['l07'], fillerWords: ['l04'], repetition: ['l08'],
  discoveryQuestions: ['l08', 'l07'], customerNameUsage: ['l04'], productMentions: ['l10'], benefitStatements: ['l11', 'l10'], pricing: ['l12', 'l11'],
  objectionHandling: ['l13'], closingAttempts: ['l15'], appointmentRequests: ['l15', 'l07'], followUpCommitment: ['l16'], scriptAdherence: ['l04'], objectiveCompletion: ['l01'],
};

export interface Recommendation { key: string; metricId: MetricId; title: string; why: string; lessonId: string; average: number }

/** Weakest average metric scores over recent sessions -> lesson ids. Deterministic. */
export function recommend(rows: SessionRecord[], completedLessons: string[] = [], limit = 3, lessonTitle: (id: string) => string = (id) => id): Recommendation[] {
  const recent = [...rows].sort((a, b) => b.startedAt - a.startedAt).slice(0, 5);
  const totals = new Map<MetricId, { sum: number; n: number }>();
  for (const r of recent) for (const id of METRIC_IDS) { const s = r.scores[id]; if (s != null) { const t = totals.get(id) || { sum: 0, n: 0 }; t.sum += s; t.n++; totals.set(id, t); } }
  const ranked = [...totals.entries()].map(([id, t]) => ({ id, avg: t.sum / t.n })).filter((x) => x.avg < 75).sort((a, b) => a.avg - b.avg || a.id.localeCompare(b.id));
  const done = new Set(completedLessons);
  const out: Recommendation[] = [];
  const used = new Set<string>();
  for (const w of ranked) {
    const lessonId = METRIC_LESSONS[w.id].find((l) => !used.has(l)) || METRIC_LESSONS[w.id][0];
    if (used.has(lessonId)) continue;
    used.add(lessonId);
    out.push({ key: `${w.id}:${lessonId}`, metricId: w.id, lessonId, average: Math.round(w.avg), title: `${METRIC_LABELS[w.id]}: ${lessonTitle(lessonId)}`, why: `Averaging ${Math.round(w.avg)}/100 over your last ${Math.min(5, recent.length)} call${recent.length === 1 ? '' : 's'}.${done.has(lessonId) ? ' You completed this module; practise it again.' : ''}` });
    if (out.length >= limit) break;
  }
  return out;
}
