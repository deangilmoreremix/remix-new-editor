/**
 * The summary the hosted Advanced AI pod returns from GET /api/host/training-summary:
 *   { totals: {calls, minutes, averageScore}, trend: [{at, score}], categories: [{id, label, score /10}],
 *     recent: [{id, scenarioId, at, scenarioTitle, industry, score, objectivesMet, objectivesTotal}], generatedAt }
 * Unknown or malformed rows are dropped rather than rendered as data.
 */
export interface HostedSummary {
  totals: { calls: number; minutes: number; averageScore: number };
  trend: Array<{ at: string; score: number }>;
  categories: Array<{ id: string; label: string; score: number | null }>;
  recent: Array<{ id: number | null; scenarioId: number | null; at: string; scenarioTitle: string; industry: string; score: number; objectivesMet: number; objectivesTotal: number }>;
  generatedAt: string;
}
const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const fin = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const str = (v: unknown) => (typeof v === 'string' ? v.trim() : '');

export function normalizeHostedSummary(payload: unknown): HostedSummary | null {
  if (!isObj(payload) || !isObj(payload.totals)) return null;
  const t = payload.totals;
  const arr = (v: unknown) => (Array.isArray(v) ? v.filter(isObj) : []);
  return {
    totals: { calls: fin(t.calls) ? Math.max(0, t.calls) : 0, minutes: fin(t.minutes) ? Math.max(0, t.minutes) : 0, averageScore: fin(t.averageScore) ? Math.min(100, Math.max(0, t.averageScore)) : 0 },
    trend: arr(payload.trend).map((p) => ({ at: str(p.at), score: p.score as number })).filter((p) => p.at && fin(p.score)),
    categories: arr(payload.categories).map((c) => ({ id: str(c.id), label: str(c.label) || str(c.id), score: fin(c.score) ? c.score : null })).filter((c) => c.id),
    recent: arr(payload.recent).map((c) => ({
      id: fin(c.id) ? c.id : null, scenarioId: Number.isInteger(Number(c.scenarioId)) ? Number(c.scenarioId) : null, at: str(c.at),
      scenarioTitle: str(c.scenarioTitle) || 'Practice call', industry: str(c.industry), score: fin(c.score) ? c.score : 0,
      objectivesMet: fin(c.objectivesMet) ? Math.max(0, c.objectivesMet) : 0, objectivesTotal: fin(c.objectivesTotal) ? Math.max(0, c.objectivesTotal) : 0,
    })).filter((c) => c.at),
    generatedAt: str(payload.generatedAt),
  };
}
