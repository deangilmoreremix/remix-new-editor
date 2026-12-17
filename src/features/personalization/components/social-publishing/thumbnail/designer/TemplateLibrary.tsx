'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Copy, LayoutTemplate, Pencil, Search, Star, Trash2, Users } from 'lucide-react';
import type { DesignProject } from './model';
import { chip, inputStyle } from './designerUi';
import {
  applicableEffects, asTemplate, claimOwner, clerkUserId, customCategories, customTemplates, deleteDesign, DEFAULT_CATEGORY, fieldsUsed, filterCustomTemplates, getFavorites,
  listDesigns, noteDeleted, pushFavorites, restoreBrandFonts, saveDesign, syncDesigns, syncFavorites, templateKey, toggleFavorite, makeTemplatePreview, getFavoritesAt, type DesignRemote, type SavedDesign,
} from './personalized';

interface Props {
  /** The design on the canvas: what "Save as template" saves. */
  project: DesignProject;
  /** Open a template for editing; `animation` is the motion saved with it. */
  onOpen: (project: DesignProject, animation: string | null) => void;
  /** Choose a template for a bulk run (null to go back to the built-in layout). */
  onUseInBulk?: (design: SavedDesign | null) => void;
  bulkName?: string | null;
  remote?: DesignRemote | null;
  userId?: string | null;
  refreshKey?: unknown;
}

const tagsFrom = (s: string) => s.split(/[,\n]/).map((t) => t.trim()).filter(Boolean);

/** Your own reusable templates: save the open design as one, then search, star, open, copy or delete them. */
export default function TemplateLibrary({ project, onOpen, onUseInBulk, bulkName = null, remote = null, userId, refreshKey }: Props) {
  const [all, setAll] = useState<SavedDesign[]>([]);
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('All');
  const [starred, setStarred] = useState(false);
  const [favs, setFavs] = useState<string[]>(() => getFavorites());
  const [name, setName] = useState('');
  const [cat, setCat] = useState('');
  const [tags, setTags] = useState('');
  const [motion, setMotion] = useState('');
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const uid = userId === undefined ? clerkUserId() : userId;
  const online = !!remote && !!uid;

  const refresh = useCallback(async () => { try { setAll(await listDesigns()); } catch { setAll([]); } }, []);
  useEffect(() => { void refresh(); }, [refresh, refreshKey]);
  useEffect(() => { let live = true; void syncFavorites().then((ids) => { if (live) setFavs(ids); }); return () => { live = false; }; }, []);

  const templates = useMemo(() => customTemplates(all), [all]);
  const categories = useMemo(() => customCategories(templates), [templates]);
  const shown = useMemo(() => {
    const list = filterCustomTemplates(templates, { query, category });
    const keep = starred ? list.filter((d) => favs.includes(templateKey(d.name))) : list;
    return [...keep].sort((a, b) => Number(favs.includes(templateKey(b.name))) - Number(favs.includes(templateKey(a.name))));
  }, [templates, query, category, starred, favs]);
  const motions = useMemo(() => applicableEffects(project), [project]);

  const sync = async () => { if (remote && uid) { try { await syncDesigns({ remote, uid }); await refresh(); } catch { /* the status of syncing is shown by Saved designs */ } } };
  const open = async (d: SavedDesign) => { if (d.fonts) await restoreBrandFonts(d.fonts); onOpen(structuredClone(d.project), d.project.template?.animation ?? null); };
  const star = (d: SavedDesign) => { const next = toggleFavorite(templateKey(d.name)); setFavs(next); void pushFavorites({ ids: next, at: getFavoritesAt() }); };

  const saveAs = async () => {
    setError(null); setNote(null);
    const clean = name.trim();
    if (!clean) { setError('Give the template a name first.'); return; }
    if (project.layers.length === 0) { setError('The canvas is empty. Add something to the design, then save it as a template.'); return; }
    setBusy(true);
    try {
      const preview = await makeTemplatePreview(project);
      const hadAny = (await listDesigns()).length > 0;
      const r = await saveDesign(clean, asTemplate(project, { category: cat || DEFAULT_CATEGORY, tags: tagsFrom(tags), preview, animation: motion || undefined }));
      if (!r.ok) { setError(r.message); return; }
      if (online && uid && !hadAny) await claimOwner(uid);
      setNote(`Saved "${r.design.name}" as a template${preview ? '' : ' (its preview picture could not be drawn)'}.${r.durable ? '' : ' This browser is blocking storage, so it is gone when you close the page.'}`);
      setName(''); setTags('');
      await refresh(); void sync();
    } finally { setBusy(false); }
  };

  const copy = async (d: SavedDesign) => {
    setError(null);
    const base = `${d.name} copy`.slice(0, 80);
    let next = base, n = 2;
    const names = new Set(all.map((x) => x.name));
    while (names.has(next)) next = `${base.slice(0, 74)} ${n++}`;
    const r = await saveDesign(next, structuredClone(d.project));
    if (r.ok) { setNote(`Copied to "${r.design.name}".`); await refresh(); void sync(); } else setError(r.message);
  };

  const remove = async (d: SavedDesign) => {
    setError(null);
    const ids = all.filter((x) => x.name === d.name).map((x) => x.id);
    if (online) for (const id of ids) if (!(await noteDeleted(id))) { setError('The delete could not be recorded, so the template was kept. Try again.'); return; }
    for (const id of ids) await deleteDesign(id);
    setNote(`Deleted "${d.name}" and its earlier versions.`);
    if (bulkName === d.name) onUseInBulk?.(null);
    await refresh(); void sync();
  };

  return (
    <div className="space-y-2 rounded-xl p-2.5" style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.08)' }} data-testid="template-library">
      <p className="flex items-center gap-1.5 text-[11px] font-semibold text-white/80"><LayoutTemplate size={12} />My templates<span className="text-[10px] font-normal text-white/40">{templates.length ? `· ${templates.length}` : ''}</span></p>

      <details className="rounded-lg p-2" style={{ background: 'rgba(0,0,0,0.2)' }} data-testid="save-template">
        <summary className="cursor-pointer text-[11px] text-white/70">Save the open design as a template</summary>
        <div className="mt-2 space-y-1.5">
          <input value={name} onChange={(e) => setName(e.target.value)} maxLength={80} placeholder="Template name" aria-label="Template name" data-testid="template-name" className="w-full rounded-lg px-2 py-1 text-[11px]" style={inputStyle} />
          <div className="grid grid-cols-2 gap-1.5">
            <label className="text-[10px] text-white/50">Category
              <input list="template-categories" value={cat} onChange={(e) => setCat(e.target.value)} maxLength={30} placeholder={DEFAULT_CATEGORY} data-testid="template-category" className="mt-0.5 w-full rounded-lg px-2 py-1 text-[11px]" style={inputStyle} />
              <datalist id="template-categories">{categories.map((c) => <option key={c} value={c} />)}</datalist>
            </label>
            <label className="text-[10px] text-white/50">Tags (commas)
              <input value={tags} onChange={(e) => setTags(e.target.value)} placeholder="dental, offer" data-testid="template-tags" className="mt-0.5 w-full rounded-lg px-2 py-1 text-[11px]" style={inputStyle} />
            </label>
          </div>
          <label className="block text-[10px] text-white/50">Motion for its GIF
            <select value={motion} onChange={(e) => setMotion(e.target.value)} data-testid="template-motion" className="mt-0.5 w-full rounded-lg px-2 py-1 text-[11px]" style={inputStyle}>
              <option value="">None (a still)</option>
              {motions.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
            </select>
          </label>
          {fieldsUsed(project).length === 0 && project.layers.some((l) => l.kind === 'text') && (
            <p role="status" data-testid="template-no-fields" className="text-[10px] text-amber-200">This design has no fields yet, so every contact would get the same wording. In Layers, pick a text layer and use &ldquo;Insert a field&rdquo; to put a name or business in it.</p>
          )}
          <p className="text-[10px] text-white/40">Put fields like {'{{firstName}}'} in its text; each contact&rsquo;s own values, logo and website picture replace them. A contact with no logo simply gets none.</p>
          <button type="button" onClick={() => void saveAs()} disabled={busy} data-testid="template-save" className="rounded-lg px-3 py-1.5 text-[11px] font-semibold text-black disabled:opacity-50" style={{ background: '#d9ff00' }}>{busy ? 'Saving…' : 'Save as template'}</button>
        </div>
      </details>

      {note && <p role="status" data-testid="template-note" className="text-[10px] text-emerald-300">{note}</p>}
      {error && <p role="alert" className="text-[10px] text-amber-300">{error}</p>}

      {templates.length === 0 ? (
        <p className="text-[10px] leading-snug text-white/45" data-testid="template-library-empty">No templates yet. Design something, then use &ldquo;Save the open design as a template&rdquo;. It shows up here with a picture, ready to reuse for any contact.</p>
      ) : (
        <>
          <div className="relative"><Search size={12} className="absolute left-2 top-2 text-white/40" /><input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search my templates" aria-label="Search my templates" data-testid="template-search" className="w-full rounded-lg py-1.5 pl-7 pr-2 text-[11px]" style={inputStyle} /></div>
          <div className="flex flex-wrap gap-1" role="radiogroup" aria-label="My template category">
            {['All', ...categories].map((c) => <button key={c} type="button" role="radio" aria-checked={category === c} onClick={() => setCategory(c)} className="rounded-full px-2 py-0.5 text-[10px]" style={chip(category === c)}>{c}</button>)}
            <button type="button" aria-pressed={starred} onClick={() => setStarred((s) => !s)} data-testid="template-starred" className="flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px]" style={chip(starred)}><Star size={10} />Starred</button>
          </div>
          {shown.length === 0 ? <p className="text-[11px] text-white/45" data-testid="template-none">No template matches. Try fewer words, or choose All.</p> : (
            <ul className="grid max-h-72 grid-cols-2 gap-2 overflow-y-auto pr-1" data-testid="template-cards">
              {shown.map((d) => {
                const t = d.project.template;
                const key = templateKey(d.name);
                const fields = fieldsUsed(d.project);
                const inBulk = bulkName === d.name;
                return (
                  <li key={d.id} className="space-y-1 rounded-lg p-1.5" style={{ background: 'rgba(255,255,255,0.04)', border: `1px solid ${inBulk ? 'rgba(217,255,0,0.5)' : 'rgba(255,255,255,0.08)'}` }} data-testid={`template-card-${d.name}`}>
                    <button type="button" onClick={() => void open(d)} aria-label={`Open template ${d.name}`} data-testid={`my-template-${d.name}`} className="relative block w-full overflow-hidden rounded-md text-left" style={{ aspectRatio: `${d.width} / ${d.height}`, background: 'rgba(0,0,0,0.3)' }}>
                      {t?.preview ? <img src={t.preview} alt={`${d.name} preview`} className="absolute inset-0 h-full w-full object-cover" /> : <span className="absolute inset-0 grid place-items-center text-[10px] text-white/40">No preview</span>}
                    </button>
                    <p className="truncate text-[11px] font-medium text-white/85" title={d.name}>{d.name}</p>
                    <p className="truncate text-[10px] text-white/45">{t?.category || DEFAULT_CATEGORY} · {d.width}×{d.height}{fields.length ? ` · ${fields.length} field${fields.length === 1 ? '' : 's'}` : ''}{t?.animation ? ' · motion' : ''}</p>
                    {!!t?.tags.length && <p className="truncate text-[10px] text-white/35">{t.tags.map((x) => `#${x}`).join(' ')}</p>}
                    <div className="flex items-center gap-1">
                      <button type="button" aria-pressed={favs.includes(key)} aria-label={favs.includes(key) ? `Unstar ${d.name}` : `Star ${d.name}`} onClick={() => star(d)} data-testid={`template-star-${d.name}`} className="rounded p-1 hover:bg-white/10" style={{ color: favs.includes(key) ? '#d9ff00' : 'rgba(255,255,255,0.5)' }}><Star size={12} fill={favs.includes(key) ? 'currentColor' : 'none'} /></button>
                      <button type="button" aria-label={`Edit ${d.name}`} title="Open to edit" onClick={() => void open(d)} className="rounded p-1 text-white/50 hover:bg-white/10"><Pencil size={12} /></button>
                      <button type="button" aria-label={`Copy ${d.name}`} title="Make a copy" onClick={() => void copy(d)} data-testid={`template-copy-${d.name}`} className="rounded p-1 text-white/50 hover:bg-white/10"><Copy size={12} /></button>
                      {onUseInBulk && <button type="button" aria-label={inBulk ? `Stop using ${d.name} for bulk` : `Use ${d.name} for bulk`} aria-pressed={inBulk} title={inBulk ? 'Used for the bulk run (click to stop)' : 'Use for a bulk run'} onClick={() => onUseInBulk(inBulk ? null : d)} data-testid={`template-bulk-${d.name}`} className="rounded p-1 hover:bg-white/10" style={{ color: inBulk ? '#d9ff00' : 'rgba(255,255,255,0.5)' }}><Users size={12} /></button>}
                      <button type="button" aria-label={`Delete ${d.name}`} title="Delete this template" onClick={() => void remove(d)} data-testid={`template-delete-${d.name}`} className="ml-auto rounded p-1 text-white/50 hover:bg-white/10"><Trash2 size={12} /></button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </>
      )}
    </div>
  );
}

