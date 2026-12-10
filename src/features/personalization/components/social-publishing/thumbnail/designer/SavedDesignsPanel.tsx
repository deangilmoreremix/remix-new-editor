import React, { useCallback, useEffect, useState } from 'react';
import { Save, Trash2 } from 'lucide-react';
import type { DesignProject } from './model';
import { chip, inputStyle } from './designerUi';
import { deleteDesign, listDesigns, restoreBrandFonts, saveDesign, type SavedDesign } from './personalized';

interface Props { project: DesignProject; onOpen: (project: DesignProject) => void }

const when = (at: number) => new Date(at).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });

/** Save the design in this browser and reopen an earlier version. Same name = a new revision. */
export default function SavedDesignsPanel({ project, onOpen }: Props) {
  const [name, setName] = useState('');
  const [list, setList] = useState<SavedDesign[]>([]);
  const [note, setNote] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => { setList(await listDesigns()); }, []);
  useEffect(() => { void refresh(); }, [refresh]);

  const save = async () => {
    setError(null); setNote(null);
    const r = await saveDesign(name, project);
    if (r.ok) {
      if (r.durable) setNote(`Saved "${r.design.name}".`);
      else setError(`Kept for now as "${r.design.name}", but this browser is blocking storage, so it will be gone when you close or reload this page. Download your thumbnail to keep it.`);
      await refresh();
    } else setError(r.message);
  };

  return (
    <div className="space-y-2 rounded-xl p-3" style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.08)' }} data-testid="saved-designs">
      <p className="text-[10px] font-bold uppercase tracking-widest text-white/30">Saved designs</p>
      <div className="flex items-center gap-1.5">
        <input value={name} onChange={(e) => setName(e.target.value)} maxLength={80} placeholder="Name this design" aria-label="Design name" className="min-w-0 flex-1 rounded-lg px-2 py-1 text-[11px]" style={inputStyle} />
        <button type="button" onClick={save} className="flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] text-white/80" style={chip(false)}><Save size={12} />Save</button>
      </div>
      <p className="text-[10px] text-white/40">Kept in this browser only. Saving the same name again keeps the earlier versions.</p>
      {note && <p role="status" className="text-[10px] text-emerald-300">{note}</p>}
      {error && <p role="alert" className="text-[10px] text-amber-300">{error}</p>}
      {list.length === 0 ? <p className="text-[10px] text-white/40">Nothing saved yet.</p> : (
        <ul className="max-h-40 space-y-1 overflow-auto">
          {list.map((d) => (
            <li key={d.id} className="flex items-center gap-1.5 text-[11px] text-white/70">
              <button type="button" onClick={async () => { if (d.fonts) await restoreBrandFonts(d.fonts); onOpen(structuredClone(d.project)); }} className="min-w-0 flex-1 truncate rounded-lg px-2 py-1 text-left hover:bg-white/10" title="Open this version">{d.name} <span className="text-white/40">· {d.width}×{d.height} · {when(d.at)}</span></button>
              <button type="button" aria-label={`Delete ${d.name}`} onClick={async () => { await deleteDesign(d.id); await refresh(); }} className="rounded-lg p-1 text-white/50 hover:bg-white/10"><Trash2 size={12} /></button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
