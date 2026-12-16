import React from 'react';

export interface ChartPoint { label: string; value: number }

/** Dependency-free inline SVG line chart (0-100). Scales to its container; the data is also exposed as text for screen readers. */
export function LineChart({ points, title, height = 140 }: { points: ChartPoint[]; title: string; height?: number }) {
  const W = 320, H = 100, P = 8;
  if (points.length === 0) return <p className="text-sm text-ss-ink3">No data yet.</p>;
  const x = (i: number) => (points.length === 1 ? W / 2 : P + (i * (W - 2 * P)) / (points.length - 1));
  const y = (v: number) => H - P - (Math.max(0, Math.min(100, v)) / 100) * (H - 2 * P);
  const d = points.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(p.value).toFixed(1)}`).join(' ');
  const summary = `${title}: ${points.map((p) => `${p.label} ${Math.round(p.value)}`).join(', ')}`;
  return (
    <figure className="m-0 min-w-0">
      <svg role="img" aria-label={summary} viewBox={`0 0 ${W} ${H}`} className="block w-full" style={{ height }} preserveAspectRatio="none">
        {[0, 50, 100].map((g) => <line key={g} x1={P} x2={W - P} y1={y(g)} y2={y(g)} stroke="rgb(var(--ss-line))" strokeWidth="1" vectorEffect="non-scaling-stroke" />)}
        <path d={d} fill="none" stroke="rgb(var(--ss-action))" strokeWidth="2" vectorEffect="non-scaling-stroke" />
        {points.map((p, i) => <circle key={i} cx={x(i)} cy={y(p.value)} r="2.5" fill="rgb(var(--ss-action))"><title>{`${p.label}: ${Math.round(p.value)}`}</title></circle>)}
      </svg>
      <figcaption className="sr-only">{summary}</figcaption>
    </figure>
  );
}

export function ScoreBar({ label, value, note }: { label: string; value: number | null; note?: string }) {
  const v = value == null ? 0 : Math.max(0, Math.min(100, value));
  return (
    <div className="min-w-0">
      <div className="flex items-baseline justify-between gap-2 text-xs">
        <span className="min-w-0 truncate text-ss-ink">{label}</span>
        <span className="flex-none tabular-nums text-ss-ink2">{value == null ? 'n/a' : Math.round(v)}{note ? <span className="ml-1 text-ss-ink3">{note}</span> : null}</span>
      </div>
      <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-ss-sunken" role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(v)}>
        <div className="h-full rounded-full bg-ss-action" style={{ width: `${v}%` }} />
      </div>
    </div>
  );
}
