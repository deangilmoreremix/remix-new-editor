import React, { useCallback, useEffect, useState } from 'react';
import { GitCompare, Save, Trash2 } from 'lucide-react';
import type { DesignProject } from './model';
import { chip, inputStyle } from './designerUi';
import { loadImage } from './designerAssets';
import { exportProject } from './exportImage';
import type { RenderAssets } from './render';
import { claimOwner, clerkUserId, deleteDesign, listDesigns, noteDeleted, resetForAccount, diffProjects, restoreBrandFonts, saveDesign, syncDesigns, type DesignRemote, type SavedDesign } from './personalized';

interface Props { project: DesignProject; onOpen: (project: DesignProject) => void; /** The account copy. Left out where the app has no signed-in client: then designs stay in this browser. */ remote?: DesignRemote | null; /** Signed-in user id; defaults to the Clerk session. */ userId?: string | null }

const when = (at: number) => new Date(at).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });


/** Draws a saved version to a small picture so two versions can be looked at side by side. */
async function previewOf(p: DesignProject): Promise<string> {
  const srcs = new Set<string>();
  for (const l of p.layers) if (l.kind === 'image' && l.src) srcs.add(l.src);
  if (p.background.imageSrc) srcs.add(p.background.imageSrc);
  const assets: RenderAssets = {};
  await Promise.all([...srcs].map(async (u) => { try { assets[u] = await loadImage(u); } catch { /* a picture that no longer loads is drawn as missing, as in the editor */ } }));
  return (await exportProject(p, assets, { format: 'image/png', maxBytes: null, width: 480 })).dataUrl;
}

type Side = { design: SavedDesign; url: string | null };

/** Save the design in this browser and reopen an earlier version. Same name = a new revision. */
export default function SavedDesignsPanel({ project, onOpen, remote = null, userId }: Props) {
  const [name, setName] = useState('');
  const [list, setList] = useState<SavedDesign[]>([]);
  const [note, setNote] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [picked, setPicked] = useState<string[]>([]);
  const [cmp, setCmp] = useState<{ a: Side; b: Side } | null>(null);
  const [cmpError, setCmpError] = useState<string | null>(null);

  const [cloud, setCloud] = useState<string | null>(null);
  const [foreign, setForeign] = useState(false);
  const uid = userId === undefined ? clerkUserId() : userId;
  const online = !!remote && !!uid;

  const refresh = useCallback(async () => { setList(await listDesigns()); }, []);
  /** Brings this browser and the account into step; a failure only changes the status line, never the saved designs. */
  const sync = useCallback(async () => {
    if (!remote || !uid) { setCloud(null); return; }
    setCloud('Syncing with your account…');
    const r = await syncDesigns({ remote, uid });
    setForeign(!!r.foreign);
    if (r.error) setCloud(r.error);
    else setCloud(r.tooLarge ? `In your account. ${r.tooLarge} design${r.tooLarge === 1 ? ' is' : 's are'} too large to send and stay on this device.` : 'Saved to your account.');
    await refresh();
  }, [remote, uid, refresh]);
  useEffect(() => { void refresh(); void sync(); }, [refresh, sync]);

  const togglePick = (id: string) => setPicked((cur) => cur.includes(id) ? cur.filter((x) => x !== id) : [...cur.slice(-1), id]);
  const compare = async () => {
    const two = picked.map((id) => list.find((d) => d.id === id)).filter((d): d is SavedDesign => !!d).sort((x, y) => x.at - y.at);
    if (two.length !== 2) return;
    setCmpError(null);
    setCmp({ a: { design: two[0], url: null }, b: { design: two[1], url: null } });
    try {
      const [ua, ub] = await Promise.all([previewOf(two[0].project), previewOf(two[1].project)]);
      setCmp({ a: { design: two[0], url: ua }, b: { design: two[1], url: ub } });
    } catch { setCmpError('One of these versions could not be drawn, so only the list of changes is shown.'); }
  };
  const restore = async (d: SavedDesign) => { if (d.fonts) await restoreBrandFonts(d.fonts); onOpen(structuredClone(d.project)); setCmp(null); };
  const keepBoth = async (d: SavedDesign) => {
    // Restoring never overwrites history: the older version is saved again as the newest revision, then opened.
    const r = await saveDesign(d.name, d.project);
    if (r.ok) { await refresh(); void sync(); await restore(d); } else setError(r.message);
  };

  const save = async () => {
    setError(null); setNote(null);
    const hadDesigns = (await listDesigns()).length > 0;
    const r = await saveDesign(name, project);
    // A first design saved while signed in belongs to this account even if it is never sent. Designs that were already here are left to the first sync.
    if (r.ok && online && uid && !hadDesigns) await claimOwner(uid);
    if (r.ok) {
      if (r.durable) setNote(`Saved "${r.design.name}".`);
      else setError(`Kept for now as "${r.design.name}", but this browser is blocking storage, so it will be gone when you close or reload this page. Download your thumbnail to keep it.`);
      await refresh();
      void sync();
    } else setError(r.message);
  };

  return (
    <div className="space-y-2 rounded-xl p-3" style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.08)' }} data-testid="saved-designs">
      <p className="text-[10px] font-bold uppercase tracking-widest text-white/30">Saved designs</p>
      <div className="flex items-center gap-1.5">
        <input value={name} onChange={(e) => setName(e.target.value)} maxLength={80} placeholder="Name this design" aria-label="Design name" className="min-w-0 flex-1 rounded-lg px-2 py-1 text-[11px]" style={inputStyle} />
        <button type="button" onClick={save} className="flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] text-white/80" style={chip(false)}><Save size={12} />Save</button>
      </div>
      <p className="text-[10px] text-white/40">{online ? 'Kept in this browser and in your account, so other devices can open them.' : 'Kept in this browser only (sign in to keep them in your account).'} Saving the same name again keeps the earlier versions.</p>
      {cloud && <p role="status" data-testid="saved-designs-cloud" className="text-[10px] text-white/50">{cloud}</p>}
      {foreign && uid && (
        <button type="button" data-testid="saved-designs-reset" onClick={async () => { setError(null); try { await resetForAccount(uid); setForeign(false); await refresh(); void sync(); } catch { setError('Clearing the saved designs in this browser did not finish. Some may already be gone; the list below shows what is left.'); await refresh(); } }} className="rounded-lg px-2 py-1 text-[10px] text-white/80" style={chip(false)}>Start over with this account (clears the designs saved here)</button>
      )}
      {note && <p role="status" className="text-[10px] text-emerald-300">{note}</p>}
      {error && <p role="alert" className="text-[10px] text-amber-300">{error}</p>}
      {list.length === 0 ? <p className="text-[10px] text-white/40">Nothing saved yet.</p> : (
        <ul className="max-h-40 space-y-1 overflow-auto">
          {list.map((d) => (
            <li key={d.id} className="flex items-center gap-1.5 text-[11px] text-white/70">
              <input type="checkbox" checked={picked.includes(d.id)} onChange={() => togglePick(d.id)} aria-label={`Pick ${d.name} from ${when(d.at)} to compare`} data-testid="compare-pick" className="shrink-0" />
              <button type="button" onClick={async () => { if (d.fonts) await restoreBrandFonts(d.fonts); onOpen(structuredClone(d.project)); }} className="min-w-0 flex-1 truncate rounded-lg px-2 py-1 text-left hover:bg-white/10" title="Open this version">{d.name} <span className="text-white/40">· {d.width}×{d.height} · {when(d.at)}</span></button>
              <button type="button" aria-label={`Delete ${d.name}`} onClick={async () => {
                // Record the delete first: if that fails the design stays, instead of coming back from the account later.
                setError(null);
                if (online && !(await noteDeleted(d.id))) { setError('The delete could not be recorded, so the design was kept. Try again.'); return; }
                await deleteDesign(d.id); await refresh(); void sync();
              }} className="rounded-lg p-1 text-white/50 hover:bg-white/10"><Trash2 size={12} /></button>
            </li>
          ))}
        </ul>
      )}
      {list.length > 1 && (
        <button type="button" data-testid="compare-open" disabled={picked.length !== 2} onClick={compare} title={picked.length === 2 ? 'Show the two ticked versions side by side' : 'Tick two saved versions to compare them'} className="flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] text-white/80 disabled:opacity-40" style={chip(false)}><GitCompare size={12} />Compare ticked versions ({picked.length}/2)</button>
      )}
      {cmp && <ComparePanel cmp={cmp} error={cmpError} onClose={() => setCmp(null)} onRestore={keepBoth} />}
    </div>
  );
}

const sideStyle = { background: 'rgba(0,0,0,0.25)', border: '1px solid rgba(255,255,255,0.08)' } as const;

function ComparePanel({ cmp, error, onClose, onRestore }: { cmp: { a: Side; b: Side }; error: string | null; onClose: () => void; onRestore: (d: SavedDesign) => void }) {
  const changes = diffProjects(cmp.a.design.project, cmp.b.design.project);
  const sides: Array<[string, Side]> = [['Older', cmp.a], ['Newer', cmp.b]];
  return (
    <div role="dialog" aria-label="Compare two saved versions" data-testid="compare-view" className="space-y-2 rounded-xl p-2" style={sideStyle}>
      <div className="grid grid-cols-2 gap-2">
        {sides.map(([label, s]) => (
          <figure key={label} className="space-y-1" data-testid={`compare-${label.toLowerCase()}`}>
            <figcaption className="text-[10px] text-white/50">{label} · {s.design.name} · {when(s.design.at)}</figcaption>
            {s.url ? <img src={s.url} alt={`${label} version of ${s.design.name}`} className="w-full rounded-lg" /> : <div className="aspect-video w-full animate-pulse rounded-lg bg-white/5" aria-label="Drawing this version" />}
            <button type="button" data-testid={`compare-restore-${label.toLowerCase()}`} onClick={() => onRestore(s.design)} className="w-full rounded-lg px-2 py-1 text-[11px] text-white/80" style={chip(false)}>Restore this version</button>
          </figure>
        ))}
      </div>
      {error && <p role="alert" className="text-[10px] text-amber-300">{error}</p>}
      <div>
        <p className="text-[10px] font-bold uppercase tracking-widest text-white/30">What changed</p>
        {changes.length === 0 ? <p className="text-[11px] text-white/50" data-testid="compare-same">These two versions are the same.</p> : (
          <ul className="max-h-32 list-disc space-y-0.5 overflow-auto pl-4 text-[11px] text-white/70" data-testid="compare-changes">{changes.map((c, i) => <li key={i}>{c}</li>)}</ul>
        )}
      </div>
      <button type="button" onClick={onClose} className="rounded-lg px-2 py-1 text-[11px] text-white/60" style={chip(false)}>Close comparison</button>
    </div>
  );
}
