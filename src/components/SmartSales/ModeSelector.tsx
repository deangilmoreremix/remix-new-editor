'use client';

import React from 'react';

export type SmartSalesMode = 'free' | 'local' | 'advanced' | 'academy' | 'library' | 'progress' | 'settings';

export const SMARTSALES_MODES: ReadonlyArray<{ id: SmartSalesMode; title: string; badge: string; desc: string }> = [
  { id: 'free', title: 'Free Practice', badge: 'No key needed', desc: 'Scripted AI customers, browser voices and local scoring. Runs entirely in your browser.' },
  { id: 'local', title: 'Local AI', badge: 'Runs on your device', desc: 'An AI model on your own device. The first use downloads the model.' },
  { id: 'advanced', title: 'Advanced AI', badge: 'Starts on request', desc: 'Live AI customers, scenario writing and deeper coaching on a hosted server.' },
  { id: 'academy', title: 'Academy', badge: 'Free to read', desc: '22 sales training modules from beginner to advanced.' },
  { id: 'library', title: 'Library', badge: 'Free to use', desc: '25 industries and 12 objections as scripted branching conversations.' },
  { id: 'progress', title: 'Progress', badge: 'Saved on this device', desc: 'Coaching scores, skill breakdowns and your training history.' },
  { id: 'settings', title: 'Settings', badge: 'Provider', desc: 'Which modes need a key, and your Advanced AI connection.' },
];

export interface ModeSelectorProps {
  mode: SmartSalesMode;
  onModeChange: (mode: SmartSalesMode) => void;
}

/** The studio's tab strip (Free Practice is the default). */
export function ModeSelector({ mode, onModeChange }: ModeSelectorProps) {
  const active = SMARTSALES_MODES.find((m) => m.id === mode);
  const onKey = (e: React.KeyboardEvent) => {
    const i = SMARTSALES_MODES.findIndex((m) => m.id === mode);
    const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    onModeChange(SMARTSALES_MODES[(i + step + SMARTSALES_MODES.length) % SMARTSALES_MODES.length].id);
  };
  return (
    <div>
      <div role="tablist" aria-label="SmartSales AI modes" onKeyDown={onKey} className="flex gap-1 overflow-x-auto border-b border-white/10 px-3 py-2">
        {SMARTSALES_MODES.map((m) => {
          const on = m.id === mode;
          return (
            <button
              key={m.id}
              type="button"
              role="tab"
              id={`smartsales-tab-${m.id}`}
              aria-selected={on}
              aria-controls={`smartsales-panel-${m.id}`}
              tabIndex={on ? 0 : -1}
              onClick={() => onModeChange(m.id)}
              className={`whitespace-nowrap rounded-lg px-3 py-1.5 text-[13px] transition-colors ${on ? 'bg-white/10 font-semibold text-white ring-1 ring-white/15' : 'text-white/60 hover:text-white'}`}
            >
              {m.title}
            </button>
          );
        })}
      </div>
      {active && (
        <p className="px-4 pt-2 text-xs text-white/50">
          <span className="mr-2 font-semibold uppercase tracking-wider text-white/40">{active.badge}</span>
          {active.desc}
        </p>
      )}
    </div>
  );
}

export default ModeSelector;
