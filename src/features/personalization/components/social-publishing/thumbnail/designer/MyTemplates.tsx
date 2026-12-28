'use client';

import React, { useEffect, useState } from 'react';
import { LayoutTemplate } from 'lucide-react';
import { restoreBrandFonts, listDesigns, projectHasFields, type SavedDesign } from './personalized';
import type { DesignProject } from './model';
import { chip } from './designerUi';

/** The newest saved version of each design name, newest first. */
export function latestPerName(list: SavedDesign[]): SavedDesign[] {
  const best = new Map<string, SavedDesign>();
  for (const d of list) { const cur = best.get(d.name); if (!cur || d.at > cur.at) best.set(d.name, d); }
  return [...best.values()].sort((a, b) => b.at - a.at);
}

/**
 * Your own saved designs, offered next to the built-in layouts. A design with fields ({{firstName}} ...) is filled in from
 * whichever contact is chosen, so one saved design serves every contact. Opening one replaces the canvas with it.
 */
export default function MyTemplates({ onOpen, refreshKey }: { onOpen: (project: DesignProject) => void; refreshKey?: unknown }) {
  const [items, setItems] = useState<SavedDesign[] | null>(null);
  useEffect(() => {
    let live = true;
    listDesigns().then((l) => { if (live) setItems(latestPerName(l).filter((d) => !d.project.template)); }).catch(() => { if (live) setItems([]); });
    return () => { live = false; };
  }, [refreshKey]);
  const open = async (d: SavedDesign) => { if (d.fonts) await restoreBrandFonts(d.fonts); onOpen(structuredClone(d.project)); };
  if (items === null) return null;
  return (
    <div className="space-y-1.5 rounded-xl p-2.5" style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.08)' }} data-testid="my-templates">
      <p className="flex items-center gap-1.5 text-[11px] font-semibold text-white/80"><LayoutTemplate size={12} />Saved designs to reuse</p>
      {items.length === 0
        ? <p className="text-[10px] leading-snug text-white/45" data-testid="my-templates-empty">Designs you save show up here to reuse. Save one under Layers › Saved designs; put fields like {'{{firstName}}'} in its text and it fills in for each contact.</p>
        : (
          <ul className="max-h-40 space-y-1 overflow-y-auto pr-1">
            {items.map((d) => (
              <li key={d.id}>
                <button type="button" data-testid={`my-template-${d.name}`} onClick={() => void open(d)} aria-label={`Use my template ${d.name}`} className="flex w-full items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-left text-[11px] text-white/80" style={chip(false)}>
                  <span className="min-w-0 truncate">{d.name}</span>
                  <span className="shrink-0 text-[10px] text-white/40">{d.width} × {d.height}{projectHasFields(d.project) ? ' · fields' : ''}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
    </div>
  );
}
