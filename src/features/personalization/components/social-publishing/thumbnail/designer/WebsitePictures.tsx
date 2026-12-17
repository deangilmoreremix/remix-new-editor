'use client';

import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Crop, Globe, Loader2, Upload } from 'lucide-react';
import { Hint, chip, inputStyle } from './designerUi';
import { TIPS } from './personalized/tips';
import { ROLE_LABELS, prefsFor, type AssetRole } from './personalized/assetPrefs';
import { DiscoveryError, discoverWebsitePictures, type FoundPicture, type PictureKind } from './personalized/websiteDiscovery';
import { DEPTH_INFO, ScanError, deepScanSite, fromQuick, fitQuote, recommendAssets, type BusinessFacts, type ScanDepth, type ScannedPicture } from './personalized/siteScan';
import { sameBusiness, scopeLabel } from './personalized/assetScope';
import { fileToDataUrl } from './designerAssets';
import CropTool from './CropTool';
import type { DrawableImage } from './render';

export interface PictureSlot {
  key: string;
  label: string;
  /** True when this slot already has a picture. */
  filled: boolean;
  /** The kinds of picture that usually belong here, so the likely choice is highlighted. */
  suggestFor?: PictureKind[];
  /** The role this slot gives a picture; it is remembered so the picture shows its role next time. */
  role?: AssetRole;
}

interface Props {
  /** The website typed in the contact details; the search box starts from it. */
  website: string;
  slots: PictureSlot[];
  /** Brings the picture in and puts it in the slot. Throws an Error whose message is fit to show. */
  onUse: (url: string, slotKey: string) => Promise<void>;
  /** The business these pictures are for (see personalized/assetScope.ts). Approvals and hidden pictures are remembered per business. */
  scope?: string;
  /** Brings a picture in as a copy the browser may read, so it can be cropped. Throws an Error whose message is fit to show. */
  prepare?: (url: string) => Promise<{ image: DrawableImage; w: number; h: number }>;
  /** Places an already-cropped picture (a data URL) in the slot. */
  onUseCropped?: (dataUrl: string, slotKey: string) => Promise<void>;
  /** Puts a fact the deep read found into the design's text. `confirmed` is true for a review the person said they may use. */
  onFact?: (kind: 'headline' | 'offer' | 'location' | 'testimonial' | 'color', text: string, attribution?: string) => void;
}

interface LibraryItem extends FoundPicture { name: string }
type Candidate = ScannedPicture & { name?: string; uploaded?: boolean };
type Filter = 'all' | 'suggested' | 'approved';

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

/** The most library pictures shown at once (the website search is capped the same way). */
const MAX_LIBRARY = 60;
/** The library is re-read this often, so a sign-out or a switch of account hides the previous account's pictures at once. */
const LIBRARY_REFRESH_MS = 2500;

/** Pictures already saved in the user's asset library (Personalization Hub / Asset Finder), read as they stand now. */
function useLibraryPictures(): { items: LibraryItem[]; refresh: () => LibraryItem[] } {
  const [items, setItems] = useState<LibraryItem[]>([]);
  const readRef = useRef<() => LibraryItem[]>(() => []);
  useEffect(() => {
    let live = true;
    let off: (() => void) | undefined;
    let timer: ReturnType<typeof setInterval> | undefined;
    // @ts-expect-error plain JS module
    void import('../../../../../../components/personalize/assetLibraryStore.js').then((m) => {
      if (!live) return;
      const store = m.assetLibraryStore;
      let lastKey = '';
      const read = (): LibraryItem[] => {
        // getAssets() hides pictures owned by another signed-in user (or by nobody once signed out); the raw state does not.
        const list = (store.getAssets() || []) as Array<{ role: string; name?: string; url?: string; uploadedUrl?: string; createdAt?: number | string }>;
        // New assets are appended, so the cap must keep the newest, not the oldest.
        const stamp = (v: number | string | undefined) => (typeof v === 'number' ? v : Date.parse(String(v ?? '')) || 0);
        const newestFirst = [...list].sort((x, y) => stamp(y.createdAt) - stamp(x.createdAt));
        const next: LibraryItem[] = [];
        const seen = new Set<string>();
        for (const a of newestFirst) {
          const url = a.uploadedUrl || a.url || '';
          if (!/^(https?:|data:image\/|blob:)/i.test(url) || seen.has(url)) continue;
          seen.add(url);
          next.push({ url, kind: ROLE_KIND[a.role] ?? 'other', name: a.name || nameFromUrl(url) });
          if (next.length >= MAX_LIBRARY) break;
        }
        // Name and kind are part of the key: the same address re-saved as another kind must redraw.
        const key = next.map((i) => `${i.url}|${i.kind}|${i.name}`).join('\n');
        if (live && key !== lastKey) { lastKey = key; setItems(next); }
        return next;
      };
      readRef.current = read;
      read();
      off = store.subscribe(read);
      timer = setInterval(read, LIBRARY_REFRESH_MS);
    }).catch(() => { /* the library could not be read: the website search still works */ });
    return () => { live = false; if (typeof off === 'function') off(); if (timer) clearInterval(timer); };
  }, []);
  return { items, refresh: () => readRef.current() };
}

const hostOf = (u: string) => { try { const x = new URL(u); return `${x.hostname.replace(/^www\./, '')}${x.pathname === '/' ? '' : x.pathname}`.slice(0, 48); } catch { return ''; } };
const MAX_UPLOADS = 12;
const NON_BUSINESS_ROLES = new Set<AssetRole>(['sender-logo', 'presenter', 'contact']);

export default function WebsitePictures({ website, slots, onUse, scope = '', prepare, onUseCropped, onFact }: Props) {
  const [typed, setTyped] = useState<string | null>(null);
  const address = typed ?? website;
  const [depth, setDepth] = useState<ScanDepth>('quick');
  const [found, setFound] = useState<Candidate[] | null>(null);
  const [foundScope, setFoundScope] = useState('');
  const [facts, setFacts] = useState<BusinessFacts | null>(null);
  const [degraded, setDegraded] = useState('');
  const [uploads, setUploads] = useState<Candidate[]>([]);
  const [searching, setSearching] = useState(false);
  const [status, setStatus] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [busySlot, setBusySlot] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [broken, setBroken] = useState<Set<string>>(new Set());
  const prefs = useMemo(() => prefsFor(scope), [scope]);
  const [rejected, setRejected] = useState<string[]>(() => prefs.getRejected());
  const [roles, setRoles] = useState<Record<string, AssetRole>>(() => prefs.getRoles());
  const [filter, setFilter] = useState<Filter>('all');
  const [cropping, setCropping] = useState<{ url: string; image: DrawableImage; w: number; h: number } | null>(null);
  const [cropBusy, setCropBusy] = useState(false);
  const [reviewOk, setReviewOk] = useState(false);
  const abort = useRef<AbortController | null>(null);
  const { items: library, refresh: refreshLibrary } = useLibraryPictures();
  const uid = useId().replace(/:/g, '');

  useEffect(() => () => { abort.current?.abort(); }, []);
  // What was approved or hidden belongs to one business: another business starts from its own lists.
  useEffect(() => { setRejected(prefs.getRejected()); setRoles(prefs.getRoles()); }, [prefs]);
  // A different business must not see this one's search results, uploads or facts.
  useEffect(() => {
    if (!foundScope || sameBusiness(foundScope, scope)) return;
    abort.current?.abort();
    setFound(null); setFacts(null); setDegraded(''); setUploads([]); setSelected(null); setCropping(null); setSearching(false); setStatus(''); setFoundScope(''); setReviewOk(false);
  }, [scope, foundScope]);

  const search = async () => {
    abort.current?.abort();
    const ctl = new AbortController();
    abort.current = ctl;
    setSearching(true); setError(null); setDone(null); setFound(null); setFacts(null); setDegraded(''); setSelected(null); setCropping(null); setBroken(new Set()); setStatus(''); setReviewOk(false);
    setFoundScope(scope);
    try {
      if (depth === 'deep') {
        const r = await deepScanSite(address, { signal: ctl.signal, onStatus: setStatus });
        if (abort.current !== ctl) return;
        setFound(r.pictures); setFacts(r.facts); setDegraded(r.degraded);
      } else {
        const list = await discoverWebsitePictures(address, { signal: ctl.signal, onStatus: setStatus });
        if (abort.current !== ctl) return;
        setFound(fromQuick(list, address));
      }
    } catch (e) {
      if (abort.current !== ctl) return;
      if (ctl.signal.aborted) return; // the person pressed Cancel: that is not a failure
      setError(e instanceof DiscoveryError || e instanceof ScanError || e instanceof Error ? e.message : 'That website could not be searched.');
    } finally {
      if (abort.current === ctl) { setSearching(false); setStatus(''); }
    }
  };

  const addUpload = async (file: File) => {
    setError(null);
    try {
      if (!/^image\/(png|jpe?g|webp)$/.test(file.type)) throw new Error('Use a PNG, JPEG or WebP picture.');
      if (uploads.length >= MAX_UPLOADS) throw new Error(`You can add up to ${MAX_UPLOADS} pictures here. Remove one first, or place one in a slot.`);
      const url = await fileToDataUrl(file);
      setUploads((u) => [{ url, kind: 'other', sourcePage: '', label: 'Uploaded by you', method: 'upload', suggestedRole: null, name: file.name.slice(0, 40), uploaded: true }, ...u.filter((x) => x.url !== url)]);
      setSelected(url); setDone(null); setFilter('all');
    } catch (e) { setError(e instanceof Error ? e.message : 'That picture could not be added.'); }
  };

  // A picture that can no longer be seen (its image failed, or the library no longer holds it) is not selected any more.
  const visible = <T extends FoundPicture>(list: T[]) => list.filter((p) => !broken.has(p.url) && !rejected.includes(p.url));
  const asCandidate = (p: LibraryItem): Candidate => ({ ...p, sourcePage: '', label: 'From your asset library', method: 'library', suggestedRole: null });
  const libraryC = library.map(asCandidate);
  const pool: Candidate[] = [...(found ?? []), ...uploads];
  const choosable = [...visible(pool), ...visible(libraryC)];
  const activeSelected = selected && choosable.some((p) => p.url === selected) ? selected : null;
  const selectedPic = choosable.find((p) => p.url === activeSelected) ?? null;

  const recs = useMemo(() => recommendAssets(visible(pool), {
    filled: new Set(slots.filter((x) => x.filled).map((x) => x.key)),
    rejected: new Set(rejected), roles,
    slotRoles: Object.fromEntries(slots.filter((x) => x.role && !NON_BUSINESS_ROLES.has(x.role)).map((x) => [x.key, x.role as AssetRole])),
  }), [pool, slots, rejected, roles, broken]); // eslint-disable-line react-hooks/exhaustive-deps

  const use = async (slot: PictureSlot) => {
    if (!activeSelected || busySlot) return;
    // Re-check at the moment of use: a library picture only counts while the current account still owns it.
    const stillOwned = refreshLibrary();
    const fromHere = pool.some((p) => p.url === activeSelected);
    if (!fromHere && !stillOwned.some((p) => p.url === activeSelected)) { setSelected(null); setError('That picture is no longer in your library.'); return; }
    const url = activeSelected;
    setBusySlot(slot.key); setError(null); setDone(null);
    try {
      await onUse(url, slot.key);
      if (slot.role) setRoles(prefs.approve(url, slot.role));
      setRejected(prefs.getRejected());
      setDone(`Added as ${slot.label.toLowerCase()}.`);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'That picture could not be used. Upload it instead.');
    } finally { setBusySlot(null); }
  };

  const startCrop = async () => {
    if (!activeSelected || !prepare || cropBusy) return;
    setCropBusy(true); setError(null); setDone(null);
    try {
      const r = await prepare(activeSelected);
      setCropping({ url: activeSelected, image: r.image, w: r.w, h: r.h });
    } catch (e) { setError(e instanceof Error ? e.message : 'That picture could not be opened for cropping. Upload it instead.'); }
    finally { setCropBusy(false); }
  };
  const useCropped = async (dataUrl: string, slot: PictureSlot) => {
    if (!onUseCropped || busySlot) return;
    setBusySlot(slot.key); setError(null);
    try {
      await onUseCropped(dataUrl, slot.key);
      if (slot.role && cropping) setRoles(prefs.approve(cropping.url, slot.role));
      setDone(`Added the cropped picture as ${slot.label.toLowerCase()}.`);
      setCropping(null);
    } catch (e) { setError(e instanceof Error ? e.message : 'That picture could not be used.'); }
    finally { setBusySlot(null); }
  };
  const [croppedUrl, setCroppedUrl] = useState<string | null>(null);
  useEffect(() => { if (!cropping) setCroppedUrl(null); }, [cropping]);

  const selectedKind: PictureKind | undefined = selectedPic?.kind;
  const approvedFilter = (p: FoundPicture) => !!roles[p.url];
  const suggestedUrls = new Set(Object.values(recs).map((r) => r.picture.url));
  const pass = (p: FoundPicture) => (filter === 'approved' ? approvedFilter(p) : filter === 'suggested' ? suggestedUrls.has(p.url) : true);

  const tile = (p: Candidate) => (
    <button key={p.url} type="button" aria-pressed={activeSelected === p.url} aria-label={`Picture ${p.name || p.altText || nameFromUrl(p.url)}`} onClick={() => { setSelected(p.url); setDone(null); setCropping(null); }}
      className="relative overflow-hidden rounded-md focus:outline-none focus-visible:ring-2 focus-visible:ring-[#d9ff00]"
      style={{ background: 'rgba(0,0,0,0.35)', border: `2px solid ${activeSelected === p.url ? '#d9ff00' : 'rgba(255,255,255,0.08)'}`, aspectRatio: '4 / 3' }}>
      {roles[p.url] && <span className="absolute left-0.5 top-0.5 rounded bg-black/70 px-1 text-[9px] text-[#d9ff00]" data-testid="asset-role">{ROLE_LABELS[roles[p.url]]}</span>}
      {p.label && <span className="absolute bottom-0.5 left-0.5 max-w-[92%] truncate rounded bg-black/70 px-1 text-[9px] text-white/80" data-testid="asset-label">{p.label}</span>}
      <img src={p.url} alt="" loading="lazy" referrerPolicy="no-referrer" onError={() => { setBroken((b) => new Set(b).add(p.url)); setSelected((cur) => (cur === p.url ? null : cur)); }} className="h-full w-full object-contain" />
    </button>
  );
  const grid = (label: string, list: Candidate[]) => {
    const shown = visible(list).filter(pass);
    if (!shown.length) return null;
    return (
      <div key={label}>
        <h5 className="mb-1 text-[10px] font-semibold uppercase tracking-wide text-white/50">{label} ({shown.length})</h5>
        <div className="grid grid-cols-3 gap-1.5">{shown.map((p) => tile(p))}</div>
      </div>
    );
  };

  const hiddenList = (() => { const seen = new Set<string>(); return [...pool, ...libraryC].filter((p) => rejected.includes(p.url) && !broken.has(p.url) && !seen.has(p.url) && seen.add(p.url)) as Candidate[]; })();
  const hasAnything = visible(pool).length > 0 || visible(libraryC).length > 0;
  const recEntries = Object.entries(recs);
  const sourceLine = (p: Candidate) => {
    if (p.uploaded) return 'Uploaded by you.';
    if (p.method === 'library') return 'From your asset library. It is not tied to a business, so check it belongs to this one.';
    const where = p.sourcePage ? `Found on ${hostOf(p.sourcePage)}` : 'Found by the website search';
    return `${where}${p.score !== undefined ? ` · ${Math.round(p.score * 100)}% match` : ''}${p.altText ? ` · “${p.altText}”` : ''}.`;
  };

  return (
    <section aria-labelledby={`${uid}-h`} className="space-y-2 rounded-lg p-2" style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.08)' }} data-testid="website-pictures">
      <h4 id={`${uid}-h`} className="flex items-center gap-1 text-[11px] font-semibold text-white/80"><Globe size={12} />Find pictures<Hint tip={TIPS.findPictures} /></h4>
      <p className="text-[10px] text-white/45">Look up a business&rsquo;s logo and pictures from its website or your asset library, then choose where each goes.{scope ? <> Approvals are kept for <strong className="text-white/70">{scopeLabel(scope)}</strong> only.</> : null}</p>
      <div role="group" aria-label="How deep to search" className="flex flex-wrap items-center gap-1.5" data-testid="scan-depth">
        {(['quick', 'deep'] as ScanDepth[]).map((d) => (
          <button key={d} type="button" aria-pressed={depth === d} disabled={searching} onClick={() => setDepth(d)} className="rounded-full px-2.5 py-1 text-[10px] font-medium disabled:opacity-60" style={chip(depth === d)}>{DEPTH_INFO[d].label}</button>
        ))}
        <span className="min-w-0 flex-1 text-[10px] text-white/45">{DEPTH_INFO[depth].blurb}</span>
      </div>
      <form className="flex gap-1.5" onSubmit={(e) => { e.preventDefault(); if (!searching) void search(); }}>
        <input value={address} onChange={(e) => setTyped(e.target.value)} placeholder="nairdental.com" aria-label="Business website to search" inputMode="url" autoComplete="off" className="min-w-0 flex-1 rounded-lg px-2 py-1.5 text-[11px]" style={inputStyle} />
        <button type="submit" disabled={searching || !address.trim()} className="shrink-0 rounded-lg px-3 py-1.5 text-[11px] font-medium disabled:opacity-50" style={chip(true)}>
          {searching ? <span className="inline-flex items-center gap-1"><Loader2 size={11} className="animate-spin" />Searching</span> : 'Find'}
        </button>
        {searching && <button type="button" onClick={() => { abort.current?.abort(); setSearching(false); setStatus(''); }} className="shrink-0 rounded-lg px-2 py-1.5 text-[11px] text-white/70 hover:bg-white/10">Cancel</button>}
      </form>
      <p role="status" aria-live="polite" className="min-h-[1em] text-[10px] text-white/50">{searching ? status : ''}</p>
      {error && <p role="alert" className="rounded-lg p-2 text-[11px] text-red-200" style={{ background: 'rgba(248,113,113,0.08)', border: '1px solid rgba(248,113,113,0.25)' }}>{error}</p>}
      {degraded && <p role="status" className="text-[10px] text-amber-200" data-testid="scan-degraded">{degraded}</p>}
      {found && visible(found).length === 0 && !searching && <p className="text-[10px] text-white/50">No pictures were found on that website. You can upload one instead.</p>}

      <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-2 py-1 text-[10px] text-white/70 hover:bg-white/10 focus-within:ring-2 focus-within:ring-[#d9ff00]" style={{ background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.08)' }}>
        <Upload size={11} />Upload a picture to choose from
        <input type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" aria-label="Upload a picture to choose from" data-testid="asset-upload" onChange={(e) => { const f = e.target.files?.[0]; if (f) void addUpload(f); e.target.value = ''; }} />
      </label>

      {recEntries.length > 0 && (
        <div className="space-y-1 rounded-lg p-1.5" style={{ background: 'rgba(217,255,0,0.05)', border: '1px solid rgba(217,255,0,0.2)' }} data-testid="asset-suggestions">
          <h5 className="text-[10px] font-semibold uppercase tracking-wide text-[#d9ff00]/80">Suggested for this design</h5>
          <ul className="space-y-1">
            {recEntries.map(([slotKey, r]) => {
              const slot = slots.find((x) => x.key === slotKey);
              if (!slot) return null;
              return (
                <li key={slotKey} className="flex items-center gap-1.5">
                  <img src={r.picture.url} alt="" className="h-8 w-10 shrink-0 rounded object-contain" style={{ background: 'rgba(0,0,0,0.35)' }} referrerPolicy="no-referrer" />
                  <span className="min-w-0 flex-1 text-[10px] text-white/60"><span className="block truncate text-white/80">{slot.label}</span><span className="block truncate">{r.reason}</span></span>
                  <button type="button" disabled={!!busySlot} onClick={() => { setSelected(r.picture.url); void (async () => { setBusySlot(slotKey); setError(null); setDone(null); try { await onUse(r.picture.url, slotKey); if (slot.role) setRoles(prefs.approve(r.picture.url, slot.role)); setDone(`Added as ${slot.label.toLowerCase()}.`); } catch (e) { setError(e instanceof Error ? e.message : 'That picture could not be used. Upload it instead.'); } finally { setBusySlot(null); } })(); }} aria-label={`Use suggested picture as ${slot.label}`} className="shrink-0 rounded-full px-2 py-0.5 text-[10px] disabled:opacity-50" style={chip(true)}>Use</button>
                </li>
              );
            })}
          </ul>
        </div>
      )}

      {hasAnything && (
        <div role="group" aria-label="Show" className="flex flex-wrap gap-1" data-testid="asset-filter">
          {([['all', 'All'], ['suggested', 'Suggested'], ['approved', 'Approved']] as Array<[Filter, string]>).map(([id, label]) => (
            <button key={id} type="button" aria-pressed={filter === id} onClick={() => setFilter(id)} className="rounded-full px-2 py-0.5 text-[10px]" style={chip(filter === id)}>{label}{id === 'approved' ? ` (${Object.keys(roles).length})` : id === 'suggested' ? ` (${suggestedUrls.size})` : ''}</button>
          ))}
        </div>
      )}
      {hasAnything && (
        <div className="max-h-56 space-y-2 overflow-y-auto pr-1" data-testid="website-picture-list">
          {uploads.length > 0 && grid('Uploaded by you', uploads)}
          {found && GROUPS.map((g) => grid(`${g.label}`, found.filter((p) => p.kind === g.kind)))}
          {libraryC.length > 0 && grid(libraryC.length >= MAX_LIBRARY ? `From your asset library (latest ${MAX_LIBRARY})` : 'From your asset library', libraryC)}
          {filter !== 'all' && !choosable.some(pass) && <p className="text-[10px] text-white/50">{filter === 'approved' ? 'No pictures approved for this business yet. Choose a picture and place it to approve it.' : 'No suggestions yet. Search the website first, or place a picture yourself.'}</p>}
        </div>
      )}

      {selectedPic && (
        <p className="text-[10px] text-white/55" data-testid="asset-source">{sourceLine(selectedPic)}{selectedPic.sourcePage ? <> <a href={selectedPic.sourcePage} target="_blank" rel="noopener noreferrer" className="underline">Open the page</a></> : null}</p>
      )}
      {activeSelected && !cropping && (
        <div className="space-y-1" data-testid="website-picture-slots">
          <p className="text-[10px] text-white/60" id={`${uid}-use`}>Use the selected picture as:</p>
          <div className="flex flex-wrap gap-1.5" role="group" aria-labelledby={`${uid}-use`}>
            {slots.map((x) => (
              <button key={x.key} type="button" disabled={!!busySlot} onClick={() => void use(x)} className="rounded-full px-2 py-1 text-[10px] disabled:opacity-50" style={chip(!!selectedKind && !!x.suggestFor?.includes(selectedKind))}>
                {busySlot === x.key ? 'Adding…' : x.filled ? `${x.label} ✓` : x.label}
              </button>
            ))}
          </div>
          <p className="text-[10px] text-white/40">Only use pictures you have the right to use. A picture of a person should only be used if you have their permission.</p>
          <div className="flex flex-wrap gap-1.5">
            {prepare && onUseCropped && <button type="button" data-testid="asset-crop" disabled={cropBusy} onClick={() => void startCrop()} className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[10px] text-white/80 hover:bg-white/10" style={{ border: '1px solid rgba(255,255,255,0.12)' }}><Crop size={11} />{cropBusy ? 'Opening…' : 'Crop and reposition'}</button>}
            {roles[activeSelected] && <button type="button" data-testid="asset-unapprove" onClick={() => setRoles(prefs.unapprove(activeSelected))} className="rounded-lg px-2 py-1 text-[10px] text-white/60 hover:bg-white/10">Take back approval</button>}
            <button type="button" data-testid="asset-reject" onClick={() => { const next = prefs.reject(activeSelected); setRejected(next); setRoles(prefs.getRoles()); setSelected(null); setDone(null); }} className="rounded-lg px-2 py-1 text-[10px] text-red-200 hover:bg-white/10">Not this one: hide it</button>
          </div>
        </div>
      )}
      {cropping && (
        <div className="space-y-1.5" data-testid="asset-cropper">
          {croppedUrl === null ? (
            <CropTool image={cropping.image} width={cropping.w} height={cropping.h} label={nameFromUrl(cropping.url)} onDone={(d) => setCroppedUrl(d)} onCancel={() => setCropping(null)} />
          ) : (
            <div className="space-y-1" data-testid="crop-slots">
              <img src={croppedUrl} alt="The cropped picture" className="mx-auto max-h-24 rounded-md object-contain" style={{ background: 'rgba(0,0,0,0.35)' }} />
              <p className="text-[10px] text-white/60">Use the cropped picture as:</p>
              <div className="flex flex-wrap gap-1.5">
                {slots.map((x) => <button key={x.key} type="button" disabled={!!busySlot} onClick={() => void useCropped(croppedUrl, x)} className="rounded-full px-2 py-1 text-[10px] disabled:opacity-50" style={chip(false)}>{busySlot === x.key ? 'Adding…' : x.label}</button>)}
                <button type="button" onClick={() => setCroppedUrl(null)} className="rounded-lg px-2 py-1 text-[10px] text-white/60 hover:bg-white/10">Crop again</button>
                <button type="button" onClick={() => setCropping(null)} className="rounded-lg px-2 py-1 text-[10px] text-white/60 hover:bg-white/10">Cancel</button>
              </div>
            </div>
          )}
        </div>
      )}

      {facts && onFact && (facts.headline || facts.offer || facts.location || facts.testimonial || facts.colors.length > 0) && (
        <div className="space-y-1 rounded-lg p-1.5" style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.08)' }} data-testid="scan-facts">
          <h5 className="text-[10px] font-semibold uppercase tracking-wide text-white/50">What the website says</h5>
          {([['headline', 'Headline', facts.headline], ['offer', 'Offer', facts.offer], ['location', 'Location', facts.location]] as const).map(([kind, label, f]) => f && (
            <div key={kind} className="flex items-start gap-1.5" data-testid={`fact-${kind}`}>
              <span className="min-w-0 flex-1 text-[10px] text-white/70"><span className="text-white/45">{label}: </span>{f.text}{f.sourceUrl ? <span className="text-white/35"> · {hostOf(f.sourceUrl)}</span> : null}{kind === 'offer' ? <span className="block text-amber-200/80">Read from the website. Check it is still current.</span> : null}</span>
              <button type="button" onClick={() => onFact(kind, f.text)} className="shrink-0 rounded-full px-2 py-0.5 text-[10px]" style={chip(false)}>{kind === 'headline' ? 'Use as headline' : kind === 'offer' ? 'Use as offer' : 'Use as location'}</button>
            </div>
          ))}
          {facts.testimonial && (
            <div className="space-y-0.5" data-testid="fact-testimonial">
              <p className="text-[10px] text-white/70"><span className="text-white/45">Review: </span>“{facts.testimonial.text}”{facts.testimonial.attribution ? <span className="text-white/50"> — {facts.testimonial.attribution}</span> : null}{facts.testimonial.sourceUrl ? <span className="text-white/35"> · {hostOf(facts.testimonial.sourceUrl)}</span> : null}</p>
              <label className="flex items-center gap-1.5 text-[10px] text-white/60"><input type="checkbox" checked={reviewOk} onChange={(e) => setReviewOk(e.target.checked)} />I have permission to use this review</label>
              {fitQuote(facts.testimonial.text)
                ? <button type="button" disabled={!reviewOk} onClick={() => onFact('testimonial', fitQuote(facts.testimonial!.text), facts.testimonial!.attribution)} className="rounded-full px-2 py-0.5 text-[10px] disabled:opacity-40" style={chip(false)}>Use as the review</button>
                : <span className="block text-[10px] text-white/45">This review is too long for a thumbnail without cutting it, so it is not offered. Type a short quote yourself if you have permission.</span>}
            </div>
          )}
          {facts.colors.length > 0 && (
            <div className="flex flex-wrap items-center gap-1" data-testid="fact-colors">
              <span className="text-[10px] text-white/45">Brand colours:</span>
              {facts.colors.map((c) => <button key={c} type="button" aria-label={`Use ${c} as the main brand colour`} onClick={() => onFact('color', c)} className="h-5 w-5 rounded-full" style={{ background: c, border: '1px solid rgba(255,255,255,0.4)' }} />)}
            </div>
          )}
        </div>
      )}

      {hiddenList.length > 0 && (
        <details className="text-[10px] text-white/60" data-testid="asset-rejected">
          <summary className="cursor-pointer">Hidden pictures ({hiddenList.length})</summary>
          <div className="mt-1 grid grid-cols-3 gap-1.5">
            {hiddenList.map((p) => (
              <div key={p.url} className="space-y-0.5">
                <img src={p.url} alt="" loading="lazy" referrerPolicy="no-referrer" className="aspect-[4/3] w-full rounded-md object-contain opacity-60" style={{ background: 'rgba(0,0,0,0.35)' }} />
                <button type="button" data-testid="asset-restore" aria-label={`Show ${p.name || p.altText || nameFromUrl(p.url)} again`} onClick={() => { setRejected(prefs.restore(p.url)); }} className="w-full rounded-md py-0.5 hover:bg-white/10">Show again</button>
              </div>
            ))}
          </div>
        </details>
      )}
      {done && <p role="status" className="text-[10px] text-emerald-300" data-testid="website-picture-done">{done}</p>}
    </section>
  );
}
