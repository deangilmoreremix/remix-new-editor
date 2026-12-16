import { analyzeSession, scoreMap, type CoachingReport, type CoachSession, type SessionTurn } from './CoachingEngine';
import { getStorage, type SmartSalesStorage, type StoredSession } from './Storage';
import type { SessionRecord } from '../../lib/smartsales/reports';

export interface StoredScore { overall: number; scores: SessionRecord['scores']; report: CoachingReport }

export function newSessionId(): string {
  return `ss_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
}

/** Analyse, then save session + transcript + score as one unit. Returns the stored score. */
export async function saveFinishedSession(
  storage: SmartSalesStorage,
  meta: Omit<StoredSession, 'id' | 'startedAt'> & { id?: string; startedAt?: number },
  turns: SessionTurn[],
  coach: Omit<CoachSession, 'turns'>,
): Promise<{ id: string; score: StoredScore }> {
  const id = meta.id || newSessionId();
  const report = analyzeSession({ ...coach, turns });
  const score: StoredScore = { overall: report.overall, scores: scoreMap(report), report };
  const startedAt = meta.startedAt ?? Date.now() - report.durationMs;
  await storage.saveSession({ mode: 'free', ...meta, id, startedAt, endedAt: startedAt + report.durationMs, overall: report.overall });
  await storage.saveTranscript(id, turns);
  await storage.saveScore(id, score);
  return { id, score };
}

export async function loadRecords(storage: SmartSalesStorage): Promise<SessionRecord[]> {
  const [sessions, scores] = await Promise.all([storage.listSessions(), storage.listScores<StoredScore>()]);
  const byId = new Map(scores.map((s) => [s.key, s.value]));
  return sessions.map((s) => {
    const sc = byId.get(s.id);
    return {
      id: s.id, startedAt: s.startedAt, mode: s.mode, industryId: s.industryId, industryName: (s as { industryName?: string }).industryName,
      objectionId: s.objectionId, difficulty: s.difficulty, lessonId: s.lessonId, businessName: s.businessName, customerName: s.customerName,
      outcome: s.outcome, overall: sc?.overall ?? s.overall ?? 0, scores: sc?.scores ?? {}, hasRecording: s.hasRecording,
    };
  });
}

export function safeStorage(customerId: string): SmartSalesStorage | null {
  try { return getStorage(customerId); } catch { return null; }
}
