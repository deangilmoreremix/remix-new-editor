'use client';

import React, { useMemo } from 'react';
import { AlertCircle, CheckCircle2 } from 'lucide-react';
import type { DesignProject, Measure } from './model';
import { Hint } from './designerUi';
import { TIPS, checkQuality } from './personalized';

/** The 0-100 design-quality score with the plain reason for every category. It is a design check, not a click prediction. */
export default function QualityPanel({ project, measure }: { project: DesignProject; measure: Measure }) {
  const report = useMemo(() => checkQuality({ project, measure }), [project, measure]);
  return (
    <div className="space-y-2 rounded-lg p-2" style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.08)' }} data-testid="quality-panel">
      <div className="flex items-baseline justify-between">
        <span className="text-[11px] font-semibold text-white/85">Design quality<Hint tip={TIPS.quality} /></span>
        <span className="text-sm font-semibold text-white" aria-label={`Design quality ${report.score} out of 100`}>{report.score}<span className="text-[10px] font-normal text-white/40"> / 100</span></span>
      </div>
      <p className="text-[10px] text-white/55">{report.label}</p>
      <ul className="space-y-1">
        {report.categories.map((c) => (
          <li key={c.id} className="flex items-center justify-between gap-2 text-[10px] text-white/60" title={c.note}>
            <span>{c.label}</span>
            <span className={c.score === null ? 'text-white/30' : c.score >= 80 ? 'text-emerald-300' : 'text-amber-200'}>{c.score === null ? 'not measured' : `${c.score}%`}</span>
          </li>
        ))}
      </ul>
      {report.issues.length === 0 ? <p className="flex items-center gap-1.5 text-[10px] text-emerald-300"><CheckCircle2 size={12} />No problems found by these rules.</p>
        : report.issues.map((i, n) => <p key={n} className="flex items-start gap-1.5 text-[10px] text-amber-200"><AlertCircle size={12} className="mt-0.5 shrink-0" />{i.message}</p>)}
      <p className="text-[9px] text-white/35">{report.disclaimer}</p>
    </div>
  );
}
