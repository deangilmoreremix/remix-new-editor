// The Academy's shared look: one card style, one outline button, one progress bar. AcademyPage, InteractiveTemplates and
// StudioSteps all import these, so the studio lessons cannot drift from the rest of the Academy.
import React from 'react';
import { Icon } from './icons.jsx';

export const cardCls = 'rounded-2xl border border-white/10 bg-white/[0.03] p-4';

export function GhostBtn({ onClick, children, icon, iconClass, ...rest }) {
  return (
    <button
      onClick={onClick}
      className="inline-flex items-center gap-2 rounded-xl border border-white/15 text-white text-sm px-3 py-2 hover:bg-white/5 transition"
      {...rest}
    >
      {children}
      {icon ? <Icon name={icon} size={14} className={iconClass} /> : null}
    </button>
  );
}

export function PrimaryBtn({ onClick, children, icon }) {
  return (
    <button
      onClick={onClick}
      className="inline-flex items-center gap-2 rounded-xl bg-white text-neutral-900 font-semibold text-sm px-3 py-2 hover:bg-white/90 transition"
    >
      {icon ? <Icon name={icon} size={14} /> : null}
      {children}
    </button>
  );
}

export function ProgressBar({ completed, total, size = 'sm' }) {
  const pct = total === 0 ? 0 : Math.round((completed / total) * 100);
  const height = size === 'sm' ? 'h-1.5' : 'h-2.5';
  return (
    <div className={`w-full ${height} rounded-full bg-white/10 overflow-hidden`}>
      <div
        className="h-full rounded-full bg-emerald-400 transition-all duration-300"
        style={{ width: `${pct}%` }}
      />
    </div>
  );
}
