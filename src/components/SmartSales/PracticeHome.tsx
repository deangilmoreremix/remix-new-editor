'use client';

/**
 * Presentation for the Free Practice home ("Ready for a call?"): the "Where you stand" panel and the "My latest calls" list, both
 * computed from the sessions already saved on this device. No data of its own, no storage access.
 */
import React, { useMemo } from 'react';
import { METRIC_IDS, METRIC_LABELS } from './CoachingEngine';
import { trendOf } from '../../lib/smartsales/reports/insights';
import type { SessionRecord } from '../../lib/smartsales/reports';

/** The colour of a 0-100 score: green from 75, amber from 50, red below. */
export const scoreTone = (n: number) => (n >= 75 ? 'text-ss-good' : n >= 50 ? 'text-ss-warn' : 'text-ss-bad');

const pad = (n: number) => String(n).padStart(2, '0');
export function stamp(ms: number): string {
  const d = new Date(ms);
  if (Number.isNaN(d.getTime())) return '';
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function WhereYouStand({ records, levelLabel }: { records: SessionRecord[]; levelLabel: string }) {
  const trend = useMemo(() => trendOf(records), [records]);
  const weakest = useMemo(() => {
    let low: { id: (typeof METRIC_IDS)[number]; value: number } | null = null;
    for (const id of METRIC_IDS) {
      const vals = records.map((r) => r.scores[id]).filter((v): v is number => v != null);
      if (!vals.length) continue;
      const v = vals.reduce((s, x) => s + x, 0) / vals.length;
      if (!low || v < low.value) low = { id, value: v };
    }
    return low;
  }, [records]);
  const stat = 'min-w-0';
  const lab = 'text-[15px] text-ss-ink3';
  return (
    <section aria-label="Where you stand" className="min-w-0 pt-2 lg:pt-5">
      <p className="text-[15px] text-ss-ink3">Where you stand</p>
      <h3 className="ss-display mt-3 text-2xl font-bold leading-tight sm:text-[28px]">Your calls are set to <span className="text-ss-brandtext">{levelLabel}</span></h3>
      <p className="mt-5 text-[15px] leading-relaxed text-ss-ink2">
        {records.length
          ? `Based on the average of your last ${Math.min(records.length, 10)} ${records.length === 1 ? 'call' : 'calls'}: ${trend.average} / 100.`
          : 'No calls yet. Finish one and your scores, trend and weakest skill appear here.'}
      </p>
      <dl className="mt-6 grid grid-cols-3 gap-4 border-t border-ss-line pt-5">
        <div className={stat}><dt className={lab}>Calls</dt><dd className="ss-mono mt-1 text-xl font-medium" data-stat="ss-calls">{records.length}</dd></div>
        <div className={stat}>
          <dt className={lab}>Average</dt>
          <dd className="ss-mono mt-1 text-xl font-medium">{trend.average ?? '–'}</dd>
          {trend.delta != null ? <dd className="mt-1 text-[15px] text-ss-ink3">{trend.delta > 0 ? '+' : ''}{trend.delta} trend</dd> : null}
        </div>
        <div className={stat}>
          <dt className={lab}>To work on</dt>
          <dd className="ss-display mt-1 break-words text-lg font-semibold leading-tight">{weakest ? METRIC_LABELS[weakest.id] : '–'}</dd>
          {weakest ? <dd className="ss-mono mt-1 text-sm text-ss-ink3">{Math.round(weakest.value)} / 100</dd> : null}
        </div>
      </dl>
    </section>
  );
}

export function SectionHead({ title, action }: { title: string; action?: React.ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-3 border-b border-ss-line pb-4">
      <h3 className="ss-display text-xl font-bold">{title}</h3>
      {action}
    </div>
  );
}

export function LatestCalls({ records, onSeeAll }: { records: SessionRecord[]; onSeeAll?: () => void }) {
  const recent = useMemo(() => [...records].sort((a, b) => b.startedAt - a.startedAt).slice(0, 5), [records]);
  return (
    <section aria-label="My latest calls" className="min-w-0">
      <SectionHead title="My latest calls" action={onSeeAll && records.length ? <button type="button" onClick={onSeeAll} className="ss-link text-[15px] text-ss-ink2 hover:text-ss-ink">See all</button> : null} />
      {recent.length === 0 ? (
        <p className="py-6 text-[15px] text-ss-ink2">Your finished calls are listed here, newest first.</p>
      ) : (
        <ul>
          {recent.map((r) => (
            <li key={r.id} className="grid grid-cols-[5.5rem_1fr_auto] items-start gap-x-4 border-b border-ss-line py-4 sm:grid-cols-[7.5rem_1fr_auto]">
              <span className="ss-mono pt-1 text-[13px] leading-snug text-ss-ink3">{stamp(r.startedAt)}</span>
              <span className="min-w-0">
                <span className="ss-display block break-words text-lg font-semibold leading-snug">{r.industryName || r.industryId || 'Practice call'}</span>
                <span className="block break-words text-[15px] text-ss-ink3">{[r.customerName, r.businessName].filter(Boolean).join(' · ') || (r.difficulty ? `${r.difficulty} difficulty` : '')}</span>
              </span>
              <span className={`ss-mono text-xl font-medium ${scoreTone(r.overall)}`}>{Math.round(r.overall)}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export function MayComeUp({ items, onOpen }: { items: string[]; onOpen?: () => void }) {
  return (
    <section aria-label="What may come up" className="min-w-0">
      <SectionHead title="What may come up" action={onOpen ? <button type="button" onClick={onOpen} className="ss-link text-[15px] text-ss-ink2 hover:text-ss-ink">The library</button> : null} />
      <ul className="pt-2">
        {items.map((t) => <li key={t} className="py-2.5 text-[17px] text-ss-ink2">{t}</li>)}
      </ul>
    </section>
  );
}
