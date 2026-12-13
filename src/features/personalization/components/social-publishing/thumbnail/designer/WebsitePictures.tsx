'use client';

import React, { useEffect, useId, useRef, useState } from 'react';
import { Globe, Loader2 } from 'lucide-react';
import { Hint, chip, inputStyle } from './designerUi';
import { TIPS } from './personalized/tips';
import { DiscoveryError, discoverWebsitePictures, type FoundPicture, type PictureKind } from './personalized/websiteDiscovery';

export interface PictureSlot {
  key: string;
  label: string;
  /** True when this slot already has a picture. */
  filled: boolean;
  /** The kinds of picture that usually belong here, so the likely choice is highlighted. */
  suggestFor?: PictureKind[];
}

interface Props {
  /** The website typed in the contact details; the search box starts from it. */
  website: string;
  slots: PictureSlot[];
  /** Brings the picture in and puts it in the slot. Throws an Error whose message is fit to show. */
  onUse: (url: string, slotKey: string) => Promise<void>;
}

interface LibraryItem extends FoundPicture { name: string }

const GROUPS: ReadonlyArray<{ kind: PictureKind; label: string }> = [
  { kind: 'logo', label: 'Logos' },
  { kind: 'product', label: 'Products' },
  { kind: 'reference', label: 'Brand and page pictures' },
  { kind: 'other', label: 'Other images' },
];

const ROLE_KIND: Record<string, PictureKind> = {
  logo: 'logo', product_reference: 'product', brand_reference: 'reference', background_reference: 'reference', saved_reference: 'other',
  face_identity: 'other', presenter_identity: 'other', character_identity: 'other',
};

function nameFromUrl(url: string): string {
  try {
    const last = new URL(url).pathname.split('/').filter(Boolean).pop() || new URL(url).hostname;
    return decodeURIComponent(last).slice(0, 40);
  } catch { return url.slice(0, 40); }
}

/** Pictures already saved in the user's asset library (Personalization Hub / Asset Finder), read as they stand now. */
function useLibraryPictures(): LibraryItem[] {
  const [items, setItems] = useState<LibraryItem[]>([]);
  useEffect(() => {
    let live = true;
    let off: (() => void) | undefined;
    // @ts-expect-error plain JS module
    void import('../../../../../../components/personalize/assetLibraryStore.js').then((m) => {
      if (!live) return;
      const store = m.assetLibraryStore;
      const read = () => {
        // getAssets() hides pictures owned by another signed-in user; the raw state does not.
        const list = (store.getAssets() || []) as Array<{ role: string; name?: string; url?: string; uploadedUrl?: string }>;
        const next: LibraryItem[] = [];
        const seen = new Set<string>();
        for (const a of list) {
          const url = a.uploadedUrl || a.url || '';
          if (!/^(https?:|data:image\/|blob:)/i.test(url) || seen.has(url)) continue;
          seen.add(url);
          next.push({ url, kind: ROLE_KIND[a.role] ?? 'other', name: a.name || nameFromUrl(url) });
        }
        if (live) setItems(next);
      };
      read();
      off = store.subscribe(read);
    }).catch(() => { /* the library could not be read: the website search still works */ });
    return () => { live = false; if (typeof off === 'function') off(); };
  }, []);
  return items;
}

export default function WebsitePictures({ website, slots, onUse }: Props) {
  const [typed, setTyped] = useState<string | null>(null);
  const address = typed ?? website;
  const [found, setFound] = useState<FoundPicture[] | null>(null);
  const [searching, setSearching] = useState(false);
  const [status, setStatus] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [busySlot, setBusySlot] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [broken, setBroken] = useState<Set<string>>(new Set());
  const abort = useRef<AbortController | null>(null);
  const library = useLibraryPictures();
  const uid = useId().replace(/:/g, '');

  useEffect(() => () => { abort.current?.abort(); }, []);

  const search = async () => {
    abort.current?.abort();
    const ctl = new AbortController();
    abort.current = ctl;
    setSearching(true); setError(null); setDone(null); setFound(null); setSelected(null); setBroken(new Set()); setStatus('');
    try {
      const list = await discoverWebsitePictures(address, { signal: ctl.signal, onStatus: setStatus });
      if (abort.current !== ctl) return;
      setFound(list);
    } catch (e) {
      if (abort.current !== ctl) return;
      setError(e instanceof DiscoveryError || e instanceof Error ? e.message : 'That website could not be searched.');
    } finally {
      if (abort.current === ctl) { setSearching(false); setStatus(''); }
    }
  };

  const use = async (slot: PictureSlot) => {
    if (!selected || busySlot) return;
    setBusySlot(slot.key); setError(null); setDone(null);
    try {
      await onUse(selected, slot.key);
      setDone(`Added as ${slot.label.toLowerCase()}.`);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'That picture could not be used. Upload it instead.');
    } finally { setBusySlot(null); }
  };

  const selectedKind: PictureKind | undefined = [...(found ?? []), ...library].find((p) => p.url === selected)?.kind;

  const tile = (p: FoundPicture & { name?: string }) => (
    <button key={p.url} type="button" aria-pressed={selected === p.url} aria-label={`Picture ${p.name || nameFromUrl(p.url)}`} onClick={() => { setSelected(p.url); setDone(null); }}
      className="relative overflow-hidden rounded-md focus:outline-none focus-visible:ring-2 focus-visible:ring-[#d9ff00]"
      style={{ background: 'rgba(0,0,0,0.35)', border: `2px solid ${selected === p.url ? '#d9ff00' : 'rgba(255,255,255,0.08)'}`, aspectRatio: '4 / 3' }}>
      <img src={p.url} alt="" loading="lazy" referrerPolicy="no-referrer" onError={() => setBroken((b) => new Set(b).add(p.url))} className="h-full w-full object-contain" />
    </button>
  );
  const visible = (list: FoundPicture[]) => list.filter((p) => !broken.has(p.url));
  const grid = (label: string, list: FoundPicture[]) => {
    const shown = visible(list);
    if (!shown.length) return null;
    return (
      <div key={label}>
        <h5 className="mb-1 text-[10px] font-semibold uppercase tracking-wide text-white/50">{label} ({shown.length})</h5>
        <div className="grid grid-cols-3 gap-1.5">{shown.map((p) => tile(p))}</div>
      </div>
    );
  };

  const hasAnything = (found && visible(found).length > 0) || visible(library).length > 0;

  return (
    <section aria-labelledby={`${uid}-h`} className="space-y-2 rounded-lg p-2" style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.08)' }} data-testid="website-pictures">
      <h4 id={`${uid}-h`} className="flex items-center gap-1 text-[11px] font-semibold text-white/80"><Globe size={12} />Find pictures<Hint tip={TIPS.findPictures} /></h4>
      <p className="text-[10px] text-white/45">Look up a business&rsquo;s logo and pictures from its website or your asset library, then choose where each goes.</p>
      <form className="flex gap-1.5" onSubmit={(e) => { e.preventDefault(); if (!searching) void search(); }}>
        <input value={address} onChange={(e) => setTyped(e.target.value)} placeholder="nairdental.com" aria-label="Business website to search" inputMode="url" autoComplete="off" className="min-w-0 flex-1 rounded-lg px-2 py-1.5 text-[11px]" style={inputStyle} />
        <button type="submit" disabled={searching || !address.trim()} className="shrink-0 rounded-lg px-3 py-1.5 text-[11px] font-medium disabled:opacity-50" style={chip(true)}>
          {searching ? <span className="inline-flex items-center gap-1"><Loader2 size={11} className="animate-spin" />Searching</span> : 'Find'}
        </button>
        {searching && <button type="button" onClick={() => abort.current?.abort()} className="shrink-0 rounded-lg px-2 py-1.5 text-[11px] text-white/70 hover:bg-white/10">Cancel</button>}
      </form>
      <p role="status" aria-live="polite" className="min-h-[1em] text-[10px] text-white/50">{searching ? status : ''}</p>
      {error && <p role="alert" className="rounded-lg p-2 text-[11px] text-red-200" style={{ background: 'rgba(248,113,113,0.08)', border: '1px solid rgba(248,113,113,0.25)' }}>{error}</p>}
      {found && visible(found).length === 0 && !searching && <p className="text-[10px] text-white/50">No pictures were found on that website. You can upload one instead.</p>}

      {hasAnything && (
        <div className="max-h-56 space-y-2 overflow-y-auto pr-1" data-testid="website-picture-list">
          {found && GROUPS.map((g) => grid(`${g.label}`, found.filter((p) => p.kind === g.kind)))}
          {library.length > 0 && grid('From your asset library', library)}
        </div>
      )}

      {selected && (
        <div className="space-y-1" data-testid="website-picture-slots">
          <p className="text-[10px] text-white/60" id={`${uid}-use`}>Use the selected picture as:</p>
          <div className="flex flex-wrap gap-1.5" role="group" aria-labelledby={`${uid}-use`}>
            {slots.map((s) => (
              <button key={s.key} type="button" disabled={!!busySlot} onClick={() => void use(s)} className="rounded-full px-2 py-1 text-[10px] disabled:opacity-50" style={chip(!!selectedKind && !!s.suggestFor?.includes(selectedKind))}>
                {busySlot === s.key ? 'Adding…' : s.filled ? `${s.label} ✓` : s.label}
              </button>
            ))}
          </div>
          <p className="text-[10px] text-white/40">Only use pictures you have the right to use.</p>
        </div>
      )}
      {done && <p role="status" className="text-[10px] text-emerald-300" data-testid="website-picture-done">{done}</p>}
    </section>
  );
}
