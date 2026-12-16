'use client';

/**
 * SmartSales AI progress dashboard: training history, charts, improvement trend, personal best, two-session comparison and
 * recommended modules. Free practice results come from this device. If a `hostedSummary` is passed it is shown separately,
 * clearly labelled as hosted Advanced AI results.
 */
import React, { useEffect, useMemo, useState } from 'react';
import { LESSONS } from '../../data/smartsales/lessons.js';
import { METRIC_IDS, METRIC_LABELS } from './CoachingEngine';
import { compareSessions, fetchHostedSummary, normalizeHostedSummary, recommend, sessionsToCsv, trendOf, type HostedSummary } from '../../lib/smartsales/reports';
import type { HostedViewId } from '../../lib/smartsales/hostedRoutes';
import { LineChart, ScoreBar } from './charts';
import { SmartSalesReports, download } from './SmartSalesReports';
import { useSessionRecords, useSmartSalesStorage } from './useSmartSalesStorage';

export interface DashboardPracticeContext { industryId?: string; objectionId?: string; difficulty?: string; lessonId?: string; source: 'dashboard' }
export interface SmartSalesDashboardProps {
  customerId: string;
  /** Payload of the pod's GET /api/host/training-summary. Shown as its own "Advanced AI calls" section. */
  hostedSummary?: unknown;
  onOpenLesson?: (lessonId: string) => void;
  onPractice?: (ctx: DashboardPracticeContext) => void;
  /** The hosted pod's origin once Advanced AI has been started (null before). Reading the hosted summary needs it, and never starts the pod. */
  podOrigin?: string | null;
  /** Opens an original Décroche screen (the hosted dashboard, call history) in the Advanced AI frame. */
  onOpenHosted?: (id: HostedViewId) => void;
}

const LESSON_LIST = LESSONS as unknown as Array<{ id: string; number: number; title: string; practice: { industry: string; objection: string; difficulty: string } }>;
const titleOf = (id: string) => LESSON_LIST.find((l) => l.id === id)?.title || id;
const fmtDate = (v: string | number) => { const d = new Date(v); return Number.isNaN(d.getTime()) ? String(v) : d.toLocaleDateString(undefined, { dateStyle: 'medium' }); };
const stat = 'rounded-2xl border border-white/10 bg-white/[0.03] p-4';

export function SmartSalesDashboard({ customerId, hostedSummary, onOpenLesson, onPractice, podOrigin, onOpenHosted }: SmartSalesDashboardProps) {
  const { storage, error: storageError } = useSmartSalesStorage(customerId);
  const { records, loading, error, reload } = useSessionRecords(storage);
  const [completed, setCompleted] = useState<string[]>([]);
  const [a, setA] = useState('');
  const [b, setB] = useState('');
  const [fetched, setFetched] = useState<HostedSummary | null>(null);
  const [hostedStatus, setHostedStatus] = useState<'idle' | 'loading' | 'no_session' | 'not_signed_in' | 'unreachable' | 'invalid'>('idle');
  const hosted: HostedSummary | null = useMemo(() => (hostedSummary == null ? fetched : normalizeHostedSummary(hostedSummary)), [hostedSummary, fetched]);
  // A different customer (or a closed Advanced AI session) never keeps the previous summary.
  useEffect(() => { setFetched(null); setHostedStatus('idle'); }, [customerId, podOrigin]);
  const loadHosted = async () => {
    setHostedStatus('loading');
    const r = await fetchHostedSummary(podOrigin);
    if (r.ok) { setFetched(r.summary); setHostedStatus('idle'); } else setHostedStatus(r.reason);
  };

  useEffect(() => {
    let off = false;
    storage?.allProgress().then((p) => { if (!off) setCompleted(Object.keys(p).filter((k) => p[k].completed)); }).catch(() => undefined);
    return () => { off = true; };
  }, [storage, records.length]);

  const chrono = useMemo(() => [...records].sort((x, y) => x.startedAt - y.startedAt), [records]);
  const trend = useMemo(() => trendOf(records), [records]);
  const recs = useMemo(() => recommend(records, completed, 3, titleOf), [records, completed]);
  const averages = useMemo(() => METRIC_IDS.map((id) => {
    const vals = records.map((r) => r.scores[id]).filter((v): v is number => v != null);
    return { id, label: METRIC_LABELS[id], value: vals.length ? vals.reduce((s, v) => s + v, 0) / vals.length : null };
  }), [records]);
  const ra = records.find((r) => r.id === a), rb = records.find((r) => r.id === b);
  const cmp = ra && rb ? compareSessions(ra, rb) : null;
  const best = records.find((r) => r.id === trend.bestSessionId);

  const trendText = trend.direction === 'up' ? `Up ${trend.delta} points` : trend.direction === 'down' ? `Down ${Math.abs(trend.delta || 0)} points` : trend.direction === 'flat' ? 'Holding steady' : 'Needs 2 calls';

  return (
    <div className="mx-auto flex w-full min-w-0 max-w-6xl flex-col gap-5 p-3 text-white sm:p-6" data-smartsales-dashboard>
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0"><h2 className="text-xl font-bold sm:text-2xl">Your progress</h2><p className="text-sm text-white/60">Free practice results saved on this device, and your Advanced AI calls when available.</p></div>
        <button type="button" disabled={!records.length} onClick={() => download('smartsales-sessions.csv', sessionsToCsv(chrono), 'text/csv')} className="rounded-full border border-white/20 px-4 py-2 text-xs font-bold text-white/80 hover:border-white/40 disabled:opacity-40">Download all as CSV</button>
      </header>
      {storageError ? <p role="alert" className="rounded-xl border border-yellow-400/40 bg-yellow-400/10 px-3 py-2 text-sm text-yellow-100">{storageError}</p> : null}
      {error ? <p role="alert" className="text-sm text-red-300">{error}</p> : null}

      <section aria-label="Free practice" className="flex min-w-0 flex-col gap-4">
        <h3 className="text-lg font-bold">Free practice</h3>
        {loading ? <p className="text-sm text-white/50">Loading…</p> : records.length === 0 ? (
          <p className="rounded-2xl border border-white/10 bg-white/[0.03] p-4 text-sm text-white/60" data-empty>No practice calls yet. Finish a Free Practice call and your scores, trend and recommendations will appear here.</p>
        ) : (
          <>
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              <div className={stat}><p className="text-xs uppercase tracking-wide text-white/45">Calls</p><p className="mt-1 text-2xl font-bold tabular-nums" data-stat="calls">{records.length}</p></div>
              <div className={stat}><p className="text-xs uppercase tracking-wide text-white/45">Average score</p><p className="mt-1 text-2xl font-bold tabular-nums" data-stat="average">{trend.average}</p></div>
              <div className={stat}><p className="text-xs uppercase tracking-wide text-white/45">Personal best</p><p className="mt-1 text-2xl font-bold tabular-nums" data-stat="best">{trend.best}</p>{best ? <p className="text-xs text-white/45">{fmtDate(best.startedAt)}</p> : null}</div>
              <div className={stat}><p className="text-xs uppercase tracking-wide text-white/45">Improvement</p><p className={`mt-1 text-lg font-bold ${trend.direction === 'up' ? 'text-emerald-300' : trend.direction === 'down' ? 'text-red-300' : ''}`} data-stat="trend">{trendText}</p><p className="text-xs text-white/45">Latest 3 calls vs first 3</p></div>
            </div>

            <div className={stat}>
              <h4 className="mb-2 text-sm font-bold text-primary">Score over time</h4>
              <LineChart title="Overall score by call" points={chrono.map((r) => ({ label: fmtDate(r.startedAt), value: r.overall }))} />
            </div>

            <div className={stat}>
              <h4 className="mb-3 text-sm font-bold text-primary">Skill averages</h4>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">{averages.map((m) => <ScoreBar key={m.id} label={m.label} value={m.value} />)}</div>
            </div>

            <div className={stat} data-recommendations>
              <h4 className="mb-2 text-sm font-bold text-primary">Recommended next</h4>
              {recs.length === 0 ? <p className="text-sm text-white/60">Every skill is averaging 75 or better. Keep practising at a higher difficulty.</p> : (
                <ul className="flex flex-col gap-3">{recs.map((r) => {
                  const lesson = LESSON_LIST.find((l) => l.id === r.lessonId);
                  return (
                    <li key={r.key} className="flex min-w-0 flex-col gap-1 rounded-xl bg-white/[0.04] p-3 sm:flex-row sm:items-center sm:justify-between">
                      <div className="min-w-0"><p className="break-words text-sm font-semibold">{r.title}</p><p className="text-xs text-white/55">{r.why}</p></div>
                      <div className="flex flex-none gap-2">
                        {onOpenLesson ? <button type="button" onClick={() => onOpenLesson(r.lessonId)} className="rounded-full border border-white/20 px-3 py-1.5 text-xs font-bold hover:border-white/40">Open module {lesson?.number}</button> : null}
                        {onPractice && lesson ? <button type="button" onClick={() => onPractice({ industryId: lesson.practice.industry, objectionId: lesson.practice.objection, difficulty: lesson.practice.difficulty, lessonId: lesson.id, source: 'dashboard' })} className="rounded-full bg-primary px-3 py-1.5 text-xs font-bold text-black hover:opacity-90">Practise</button> : null}
                      </div>
                    </li>
                  );
                })}</ul>
              )}
            </div>

            <div className={stat}>
              <h4 className="mb-2 text-sm font-bold text-primary">Compare two calls</h4>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {[['First call', a, setA, 'cmp-a'], ['Second call', b, setB, 'cmp-b']].map(([lab, val, set, id]) => (
                  <div key={id as string}><label htmlFor={id as string} className="mb-1 block text-xs font-semibold text-white/70">{lab as string}</label>
                    <select id={id as string} value={val as string} onChange={(e) => (set as (v: string) => void)(e.target.value)} className="w-full rounded-xl border border-white/15 bg-[#12131a] px-3 py-2 text-sm focus:border-primary focus:outline-none">
                      <option value="">Choose a call</option>{chrono.map((r) => <option key={r.id} value={r.id}>{fmtDate(r.startedAt)} · {r.industryName || r.industryId || 'Practice'} · {r.overall}</option>)}
                    </select></div>
                ))}
              </div>
              {cmp ? (
                <div className="mt-3 overflow-x-auto" data-comparison>
                  <table className="w-full min-w-[20rem] text-left text-sm">
                    <caption className="pb-2 text-left text-xs text-white/55">Overall: {ra!.overall} to {rb!.overall} ({cmp.overallDelta >= 0 ? '+' : ''}{cmp.overallDelta})</caption>
                    <thead className="text-xs uppercase text-white/45"><tr><th scope="col" className="py-1 pr-2">Skill</th><th scope="col" className="px-2">First</th><th scope="col" className="px-2">Second</th><th scope="col" className="px-2">Change</th></tr></thead>
                    <tbody>{cmp.metrics.filter((m) => m.a != null || m.b != null).map((m) => (
                      <tr key={m.id} className="border-t border-white/10"><th scope="row" className="py-1 pr-2 font-normal text-white/80">{m.label}</th><td className="px-2 tabular-nums">{m.a ?? 'n/a'}</td><td className="px-2 tabular-nums">{m.b ?? 'n/a'}</td><td className={`px-2 tabular-nums ${m.delta == null ? '' : m.delta > 0 ? 'text-emerald-300' : m.delta < 0 ? 'text-red-300' : ''}`}>{m.delta == null ? 'n/a' : `${m.delta > 0 ? '+' : ''}${m.delta}`}</td></tr>
                    ))}</tbody>
                  </table>
                </div>
              ) : <p className="mt-2 text-xs text-white/50">Pick two calls to see how each skill changed.</p>}
            </div>

            <div className={stat}>
              <h4 className="mb-2 text-sm font-bold text-primary">Training history</h4>
              <div className="overflow-x-auto"><table className="w-full min-w-[26rem] text-left text-sm" data-history>
                <thead className="text-xs uppercase text-white/45"><tr><th scope="col" className="py-1 pr-2">Date</th><th scope="col" className="px-2">Industry</th><th scope="col" className="px-2">Level</th><th scope="col" className="px-2">Outcome</th><th scope="col" className="px-2 text-right">Score</th></tr></thead>
                <tbody>{records.map((r) => <tr key={r.id} className="border-t border-white/10"><td className="py-1 pr-2">{fmtDate(r.startedAt)}</td><td className="px-2">{r.industryName || r.industryId || 'Practice'}</td><td className="px-2 capitalize">{r.difficulty || ''}</td><td className="px-2 capitalize">{r.outcome || ''}</td><td className="px-2 text-right tabular-nums">{r.overall}</td></tr>)}</tbody>
              </table></div>
            </div>
          </>
        )}
      </section>

      {!hosted && (onOpenHosted || podOrigin !== undefined) ? (
        <section aria-label="Advanced AI calls" data-hosted-empty className="flex min-w-0 flex-col gap-2 rounded-2xl border border-white/10 bg-white/[0.03] p-4">
          <h3 className="text-lg font-bold">Advanced AI calls</h3>
          <p className="text-xs text-white/60">Calls with the hosted AI customers are scored and kept in your hosted workspace. Load them here, or open the hosted dashboard. Neither starts the hosted server on its own: Advanced AI has to be running.</p>
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" data-load-hosted disabled={!podOrigin || hostedStatus === 'loading'} title={podOrigin ? undefined : 'Start Advanced AI first.'} onClick={() => void loadHosted()} className="rounded-full border border-white/20 px-4 py-2 text-xs font-bold text-white/80 hover:border-white/40 disabled:opacity-40">{hostedStatus === 'loading' ? 'Loading…' : 'Load Advanced AI results'}</button>
            {onOpenHosted ? <button type="button" data-open-hosted="progress" onClick={() => onOpenHosted('progress')} className="rounded-full bg-primary px-4 py-2 text-xs font-bold text-black hover:opacity-90">Open hosted dashboard</button> : null}
            {onOpenHosted ? <button type="button" data-open-hosted="calls" onClick={() => onOpenHosted('calls')} className="rounded-full border border-white/20 px-4 py-2 text-xs font-bold text-white/80 hover:border-white/40">Hosted call history</button> : null}
          </div>
          {!podOrigin ? <p className="text-xs text-white/45">Advanced AI is not running yet.</p> : null}
          {hostedStatus === 'not_signed_in' ? <p role="alert" className="text-xs text-yellow-200">Your hosted session has ended. Open the hosted dashboard to sign back in.</p> : null}
          {hostedStatus === 'unreachable' ? <p role="alert" className="text-xs text-yellow-200">The hosted results could not be read just now. Try again, or open the hosted dashboard.</p> : null}
          {hostedStatus === 'invalid' ? <p role="alert" className="text-xs text-yellow-200">The hosted workspace sent results this page could not read.</p> : null}
        </section>
      ) : null}

      {hosted ? (
        <section aria-label="Advanced AI calls" data-hosted className="flex min-w-0 flex-col gap-3 rounded-2xl border border-primary/30 bg-primary/5 p-4">
          <div><h3 className="text-lg font-bold">Advanced AI calls</h3><p className="text-xs text-white/60">Results from your hosted Advanced AI practice calls. These are scored by the hosted AI and are separate from the free practice results above.</p></div>
          <div className="grid grid-cols-3 gap-3">
            <div className={stat}><p className="text-xs uppercase text-white/45">Calls</p><p className="mt-1 text-xl font-bold tabular-nums">{hosted.totals.calls}</p></div>
            <div className={stat}><p className="text-xs uppercase text-white/45">Minutes</p><p className="mt-1 text-xl font-bold tabular-nums">{Math.round(hosted.totals.minutes)}</p></div>
            <div className={stat}><p className="text-xs uppercase text-white/45">Average</p><p className="mt-1 text-xl font-bold tabular-nums">{Math.round(hosted.totals.averageScore)}</p></div>
          </div>
          {hosted.trend.length ? <div className={stat}><h4 className="mb-2 text-sm font-bold text-primary">Hosted score over time</h4><LineChart title="Advanced AI score by call" points={hosted.trend.map((p) => ({ label: fmtDate(p.at), value: p.score }))} /></div> : null}
          {hosted.categories.length ? <div className={stat}><h4 className="mb-3 text-sm font-bold text-primary">Graded criteria (out of 10)</h4><div className="grid grid-cols-1 gap-3 sm:grid-cols-2">{hosted.categories.map((c) => <ScoreBar key={c.id} label={c.label} value={c.score == null ? null : c.score * 10} note={c.score == null ? undefined : `${c.score}/10`} />)}</div></div> : null}
          {hosted.recent.length ? (
            <div className={stat}><h4 className="mb-2 text-sm font-bold text-primary">Recent Advanced AI calls</h4>
              <ul className="flex flex-col gap-2">{hosted.recent.map((c, i) => <li key={`${c.id ?? i}-${c.at}`} className="flex min-w-0 flex-wrap items-baseline justify-between gap-2 border-t border-white/10 pt-2 text-sm first:border-0 first:pt-0"><span className="min-w-0 break-words">{c.scenarioTitle}{c.industry ? <span className="text-white/50"> · {c.industry}</span> : null}<span className="block text-xs text-white/45">{fmtDate(c.at)}{c.objectivesTotal ? ` · ${c.objectivesMet}/${c.objectivesTotal} objectives` : ''}</span></span><span className="font-bold tabular-nums">{Math.round(c.score)}</span></li>)}</ul>
            </div>
          ) : null}
        </section>
      ) : null}

      <div className="border-t border-white/10 pt-4"><SmartSalesReports customerId={customerId} onChange={reload} /></div>
    </div>
  );
}

export default SmartSalesDashboard;
