'use client';

import React from 'react';
import type { DesignProject } from './model';
import { chip } from './designerUi';
import { hasPlayButton, playSize, setPlayButton, type PlayStyle } from './personalized';

const STYLES: { id: PlayStyle; label: string }[] = [{ id: 'dark', label: 'Dark' }, { id: 'light', label: 'Light' }, { id: 'brand', label: 'Brand colour' }];

/** Size and look of the template's play button. Hidden when the design has none. */
export default function PlayButtonPanel({ project, brand, onChange }: { project: DesignProject; brand?: string; onChange: (next: DesignProject) => void }) {
  if (!hasPlayButton(project)) return null;
  const size = playSize(project);
  const max = Math.round(Math.min(project.width, project.height) * 0.5);
  return (
    <div className="space-y-1.5 rounded-lg p-2" style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.08)' }} data-testid="play-button-panel">
      <p className="text-[11px] font-semibold text-white/80">Play button</p>
      <label className="block text-[10px] text-white/50">Size
        <input type="range" min={32} max={max} value={Math.min(size, max)} aria-label="Play button size" onChange={(e) => onChange(setPlayButton(project, { size: Number(e.target.value) }))} className="w-full" />
      </label>
      <div className="flex gap-1">
        {STYLES.map((st) => <button key={st.id} type="button" className="flex-1 rounded-lg py-1 text-[10px]" style={chip(false)} onClick={() => onChange(setPlayButton(project, { style: st.id, brand }))}>{st.label}</button>)}
      </div>
    </div>
  );
}
