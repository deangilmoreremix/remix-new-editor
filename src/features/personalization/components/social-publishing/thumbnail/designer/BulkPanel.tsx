'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AlertCircle, CheckCircle2, Download, Loader2, RefreshCw, Upload, X } from 'lucide-react';
import { createZipBlob, safeFileName } from '../../../../../../lib/outreach/zipStore.js';
import { chip, Hint, inputStyle } from './designerUi';
import { loadDraft } from '../../../../../../lib/outreach/draft.js';
import { loadImage, naturalSize } from './designerAssets';
import { paletteFromImage } from './personalized/brandKit';
import type { ExportFormat } from './exportImage';
import { exportProjectPreferWorker } from './personalized/workerRender';
import type { DesignProject, ImageLayer } from './model';
import type { RenderAssets } from './render';
import {
  BULK_FIELDS, CSV_TEMPLATE, FIELD_CHOICES, MAX_BULK_ROWS, compileThumbnail, contactData, templateForContact, contactsFromTable, savedContactsTable, findDuplicates, guessMapping, manifestCsv,
  clearJob, customJobId, customTemplateState, getTemplate, jobProgress, listDesigns, loadJob, parseTable, restoreBrandFonts, retryable, runBatch, saveJob, MAX_CUSTOM_BYTES, customTemplates, type JobCustom, type BatchResult, type BulkJob, type BulkContact, type BulkFieldId, type BulkMapping, type ManifestRow, type ThumbData, type ThumbTemplate,
} from './personalized';
import type { Measure } from './model';

const MAX_BYTES = 2 * 1024 * 1024;
const SHOWN = 50;
/** Save the batch after this long without a change, and at the latest this long after the first unsaved change. */
const SAVE_PAUSE_MS = 700;
const SAVE_MAX_WAIT_MS = 8000;
const EXT: Record<ExportFormat, string> = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp' };
const FORMATS: { value: ExportFormat; label: string }[] = [{ value: 'image/png', label: 'PNG' }, { value: 'image/jpeg', label: 'JPEG' }, { value: 'image/webp', label: 'WebP' }];
const OVERRIDES: BulkFieldId[] = ['name', 'business', 'headline', 'offer'];

interface Made { blob: Blob; width: number; height: number; bytes: number; note: string }

const save = (blob: Blob, name: string) => {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
};

export function BulkPanel({ custom: customProp = null, template: tplProp, baseData: baseProp, width: wProp, height: hProp, measure }: { custom?: { name: string; project: DesignProject; fonts?: Record<string, string> } | null; template: ThumbTemplate | null; baseData: ThumbData | null; width: number; height: number; measure: Measure }) {
  // A batch brought back after a reload keeps the layout, size and campaign details it was made with, whatever the designer has open now.
  const [resumed, setResumed] = useState<{ template: ThumbTemplate | null; custom: JobCustom | null; base: ThumbData | null; width: number; height: number } | null>(null);
  /** Your own template (a saved design with fields) for this run. It sets the size and layout. A resumed batch uses the copy it was started with (its own, or the built-in layout), never what the designer has open now. */
  const custom = resumed ? resumed.custom : customProp;
  const template = resumed ? resumed.template : tplProp;
  const useCustom = !!custom;
  const ready = useCustom || !!template;
  const baseData = resumed ? resumed.base : baseProp;
  const width = resumed?.width ?? wProp;
  const height = resumed?.height ?? hProp;
  const customBytes = useMemo(() => { if (!custom) return 0; try { return JSON.stringify(custom).length; } catch { return Infinity; } }, [custom]);
  const [text, setText] = useState('');
  const [table, setTable] = useState<string[][]>([]);
  const [mapping, setMapping] = useState<BulkMapping>({});
  const [overrides, setOverrides] = useState<Record<string, Partial<Record<BulkFieldId, string>>>>({});
  const [removed, setRemoved] = useState<Set<string>>(new Set());
  const [format, setFormat] = useState<ExportFormat>('image/png');
  const [results, setResults] = useState<Record<string, BatchResult<Made>>>({});
  const [previews, setPreviews] = useState<Record<string, string>>({});
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState({ done: 0, total: 0 });
  const [notice, setNotice] = useState<string | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const savedTable = useMemo(() => savedContactsTable((loadDraft().contacts ?? []) as never[]), [text]);
  const savedCount = savedTable ? savedTable.split('\n').length - 1 : 0;
  const [kept, setKept] = useState<BulkJob | null>(null);
  // Bumped by Discard, a new contact list and unmount: a Resume still waiting for fonts or the saved templates then does nothing when it finishes.
  const resumeToken = useRef(0);
  useEffect(() => () => { resumeToken.current += 1; }, []);
  const jobId = useRef(typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `job-${Date.now()}`);
  useEffect(() => { let live = true; void loadJob().then((j) => { if (live && j && (j.custom || getTemplate(j.templateId) || j.templateId.startsWith('custom:'))) setKept(j); }); return () => { live = false; }; }, []);
  const [wording, setWording] = useState<{ headline: string; subtitle: string }>({ headline: '', subtitle: '' });
  const headRef = useRef<HTMLInputElement | null>(null);
  const subRef = useRef<HTMLInputElement | null>(null);
  const abort = useRef<AbortController | null>(null);
  const images = useRef(new Map<string, Promise<HTMLImageElement>>());
  const urls = useRef(new Set<string>());
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    const u = urls.current;
    return () => { mounted.current = false; abort.current?.abort(); u.forEach((x) => URL.revokeObjectURL(x)); u.clear(); images.current.clear(); };
  }, []);

  const parsed = useMemo(() => contactsFromTable(table, mapping), [table, mapping]);
  const contacts = useMemo(() => parsed.contacts.filter((c) => !removed.has(c.key)).map((c) => ({ ...c, values: { ...c.values, ...(overrides[c.key] ?? {}) } })), [parsed, removed, overrides]);
  const dups = useMemo(() => findDuplicates(contacts), [contacts]);
  const built = useMemo(() => new Map(contacts.map((c) => [c.key, contactData(c, baseData, wording)])), [contacts, baseData, wording]);
  const valid = contacts.filter((c) => (built.get(c.key)?.errors.length ?? 0) === 0);
  const headers = table[0] ?? [];

  // Keep the batch in this browser as it changes, so a reload can pick it up where it stopped. A save waits for a short pause, but never
  // longer than SAVE_MAX_WAIT_MS after the first unsaved change: while a big batch is running every picture is a change, so a plain
  // debounce would never fire and a reload mid-run would lose everything made since the last pause.
  const pendingSince = useRef<number | null>(null);
  useEffect(() => {
    if ((!template && !custom) || table.length < 2 || customBytes > MAX_CUSTOM_BYTES) return;
    const now = Date.now();
    if (pendingSince.current === null) pendingSince.current = now;
    const delay = Math.max(0, Math.min(SAVE_PAUSE_MS, pendingSince.current + SAVE_MAX_WAIT_MS - now));
    const t = setTimeout(() => {
      pendingSince.current = null;
      const rows: BulkJob['rows'] = {};
      for (const [k, r] of Object.entries(results)) {
        if (r.status === 'done' && r.result) rows[k] = { status: 'done', blob: r.result.blob, width: r.result.width, height: r.result.height, note: r.result.note };
        else if (r.status === 'failed') rows[k] = { status: 'failed', error: r.error };
      }
      let base: BulkJob['base'] = null;
      try { const j = JSON.stringify(baseData ?? null); if (j.length <= 300_000) base = JSON.parse(j); } catch { base = null; }
      void saveJob({ v: 1, id: jobId.current, templateId: custom ? customJobId(custom.name) : (template as ThumbTemplate).id, ...(custom ? { custom: { name: custom.name, project: custom.project, ...(custom.fonts ? { fonts: custom.fonts } : {}) } } : {}), width: custom ? custom.project.width : width, height: custom ? custom.project.height : height, base, text, mapping, wording, overrides, removed: [...removed], format, rows, createdAt: Date.now(), updatedAt: Date.now() });
    }, delay);
    return () => clearTimeout(t);
  }, [template, custom, customBytes, table, text, mapping, wording, overrides, removed, format, results, baseData, width, height]);

  const resume = useCallback(async (j: BulkJob) => {
    const token = ++resumeToken.current;
    const isCustom = j.templateId.startsWith('custom:');
    const tpl = isCustom ? null : getTemplate(j.templateId);
    if (isCustom ? !j.custom : !tpl) { setNotice('This unfinished batch cannot be brought back: the layout it was made with is no longer available. Discard it and start a new one.'); return; }
    // Say plainly what the batch will use: the copy of your template it was started with, which stays the same even if the saved template was edited or deleted since.
    let tplNote = '';
    if (isCustom && j.custom) {
      try { if (j.custom.fonts) await restoreBrandFonts(j.custom.fonts); } catch { /* the fonts fall back to the default type */ }
      let now: DesignProject | null = null;
      try { now = customTemplates(await listDesigns()).find((d) => d.name === j.custom!.name)?.project ?? null; } catch { now = null; }
      const st = customTemplateState(j.custom.project, now);
      tplNote = st === 'same' ? ` Using your template "${j.custom.name}".` : st === 'changed' ? ` Using the version of your template "${j.custom.name}" this batch was started with (the saved template has been edited since, so the rest will match the pictures already made).` : ` Your template "${j.custom.name}" has been deleted since; this batch keeps its own copy, so it can still be finished.`;
    }
    if (token !== resumeToken.current) return; // discarded, replaced or unmounted while it waited
    const t = parseTable(j.text);
    jobId.current = j.id;
    setResumed({ template: tpl ?? null, custom: isCustom ? j.custom ?? null : null, base: (j.base as ThumbData | null) ?? null, width: j.width, height: j.height });
    setText(j.text); setTable(t); setMapping(j.mapping as BulkMapping); setWording(j.wording); setOverrides(j.overrides); setRemoved(new Set(j.removed)); setFormat(j.format); setEditing(null);
    const res: Record<string, BatchResult<Made>> = {};
    for (const [k, r] of Object.entries(j.rows)) {
      if (r.status === 'done' && r.blob) res[k] = { key: k, status: 'done', result: { blob: r.blob, width: r.width ?? 0, height: r.height ?? 0, bytes: r.blob.size, note: r.note ?? '' } };
      else if (r.status === 'failed') res[k] = { key: k, status: 'failed', error: r.error };
    }
    setResults(res);
    setPreviews((old) => {
      Object.values(old).forEach((u) => { URL.revokeObjectURL(u); urls.current.delete(u); });
      const next: Record<string, string> = {};
      Object.entries(res).filter(([, r]) => r.status === 'done' && r.result).slice(0, SHOWN).forEach(([k, r]) => { const u = URL.createObjectURL(r.result!.blob); urls.current.add(u); next[k] = u; });
      return next;
    });
    setKept(null);
    const left = jobProgress(j, parseTable(j.text).length - 1 - j.removed.length);
    setNotice(`Brought back your batch: ${left.done} made${left.failed ? `, ${left.failed} failed` : ''}${left.left ? `, ${left.left} still to make` : ''}. Press Generate to finish the rest.${tplNote}`);
  }, []);

  const load = useCallback((fileText: string) => {
    resumeToken.current += 1;
    const t = parseTable(fileText);
    setText(fileText); setTable(t); setMapping(t[0] ? guessMapping(t[0]) : {}); setResults({}); setRemoved(new Set()); setOverrides({}); setEditing(null);
    setResumed(null); jobId.current = typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `job-${Date.now()}`;
    setPreviews((old) => { Object.values(old).forEach((u) => { URL.revokeObjectURL(u); urls.current.delete(u); }); return {}; });
    setNotice(t.length < 2 ? 'Add a header row and at least one contact.' : null);
  }, []);

  const image = (src: string) => {
    let p = images.current.get(src);
    if (!p) { p = loadImage(src); images.current.set(src, p); p.catch(() => images.current.delete(src)); }
    return p;
  };

  /** One contact: lay the template out with their values, load only the pictures they have (shared by address between contacts), draw, encode. */
  const makeOne = useCallback(async (c: BulkContact): Promise<Made> => {
    if (!template && !useCustom) throw new Error('Pick a layout first.');
    const b = built.get(c.key) ?? contactData(c, baseData, wording);
    if (b.errors.length) throw new Error(b.errors[0]);
    if (custom) {
      // Your template: this contact's values and own logo / website picture go in; a slot they have nothing for is left out.
      const ct = templateForContact(custom.project, b.data, measure);
      const assets: RenderAssets = {};
      const srcs = new Set<string>();
      for (const l of ct.project.layers) if (l.kind === 'image' && !l.hidden && l.src) srcs.add(l.src);
      if (ct.project.background.imageSrc) srcs.add(ct.project.background.imageSrc);
      for (const src of srcs) {
        try { assets[src] = await image(src); } catch { throw new Error('A picture could not be loaded. Check the link, or replace it with an uploaded picture.'); }
      }
      const out = await exportProjectPreferWorker(ct.project, assets, { format, maxBytes: MAX_BYTES });
      const note = [...b.warnings, ...(ct.left.length ? [`No ${ct.left.map((x) => (x === 'logo' ? 'logo' : 'website picture')).join(' or ')} for this contact, so that spot is left out`] : []),
        ...(ct.shrunk.length ? [`${ct.shrunk.join(' and ')} ${ct.shrunk.length > 1 ? 'were' : 'was'} made smaller to fit`] : []), ...(ct.overflow.length ? [`${ct.overflow.join(' and ')} ${ct.overflow.length > 1 ? 'are' : 'is'} still very long at the smallest size, so it may be cut`] : [])].join('; ');
      return { blob: out.blob, width: out.width, height: out.height, bytes: out.blob.size, note };
    }
    if (!template) throw new Error('Pick a layout first.');
    let compiled = compileThumbnail(template, b.data, { width, height, measure, headline: b.data.headline || undefined, subtitle: b.data.subtitle || undefined });
    const wanted = (p: typeof compiled.project) => {
      const list = p.layers.filter((l): l is ImageLayer => l.kind === 'image').map((l) => l.src);
      if (p.background.imageSrc) list.push(p.background.imageSrc);
      return Array.from(new Set(list));
    };
    const assets: RenderAssets = {};
    const sizes: Record<string, { w: number; h: number }> = {};
    for (const src of wanted(compiled.project)) {
      try { const img = await image(src); assets[src] = img; sizes[src] = naturalSize(img); }
      catch { throw new Error('A picture could not be loaded. Check the link, or replace it with an uploaded picture.'); }
    }
    // A contact with a logo but no brand colour of their own gets the colours read from that logo (in the browser, nothing sent anywhere).
    let data = b.data;
    const theirLogo = data.logoUrl ? assets[data.logoUrl] : undefined;
    if (theirLogo && !data.brandColor && data.brandMode !== 'sender') {
      const found = paletteFromImage(theirLogo as unknown as HTMLImageElement);
      if (found) data = { ...data, brandColor: found.primary, secondaryColor: found.secondary, ...(found.derived.accent ? {} : { accentColor: found.accent }) };
    }
    // Both brands, and the logo gave no colour: fall back to the sender's colours rather than leaving the layout uncoloured.
    const sb = data.senderBrand;
    if (data.brandMode === 'both' && !data.brandColor && sb?.color) data = { ...data, brandColor: sb.color, secondaryColor: sb.secondary ?? '', accentColor: sb.accent ?? '' };
    compiled = compileThumbnail(template, data, { width, height, measure, assetSizes: sizes, headline: data.headline || undefined, subtitle: data.subtitle || undefined });
    for (const src of wanted(compiled.project)) if (!assets[src]) assets[src] = await image(src);
    const out = await exportProjectPreferWorker(compiled.project, assets, { format, maxBytes: MAX_BYTES });
    const note = [...b.warnings, ...(compiled.missing.length ? [`No ${compiled.missing.join(', ')} for this contact, so that spot is left empty`] : [])].join('; ');
    return { blob: out.blob, width: out.width, height: out.height, bytes: out.blob.size, note };
  }, [template, custom, built, baseData, wording, width, height, measure, format]);

  const run = useCallback(async (only?: BulkContact[]) => {
    if (!ready || running) return;
    const list = only ?? valid;
    if (!list.length) { setNotice('There is nobody to generate for yet.'); return; }
    const ctl = new AbortController();
    abort.current = ctl;
    setRunning(true); setNotice(null);
    // The template's own saved fonts are registered before the first contact is fitted, as on Resume, so every picture of the batch uses them.
    if (custom?.fonts) { try { await restoreBrandFonts(custom.fonts); } catch { /* the default type is used */ } }
    const skip: Record<string, Made> = {};
    if (!only) for (const c of list) { const r = results[c.key]; if (r?.status === 'done' && r.result) skip[c.key] = r.result; }
    // Start the bar at the pictures already made (a resumed batch), not at zero.
    setProgress({ done: Object.keys(skip).length, total: list.length });
    const items = list.map((c) => ({ key: c.key, input: c }));
    const res = await runBatch<BulkContact, Made>({
      items, skip, signal: ctl.signal, concurrency: 2, run: (c) => makeOne(c),
      onProgress: (done, total, last) => { if (!mounted.current) return; setProgress({ done, total }); setResults((r) => ({ ...r, [last.key]: last })); },
    });
    if (!mounted.current) return;
    setResults((r) => { const n = { ...r }; for (const x of res) n[x.key] = x; return n; });
    // Pictures for the first rows only: the rest stay as blobs for the zip, so a big batch does not hold hundreds of previews.
    setPreviews((old) => {
      const next = { ...old };
      list.slice(0, SHOWN).forEach((c) => { const m = res.find((x) => x.key === c.key); if (m?.status === 'done' && m.result) { if (next[c.key]) { URL.revokeObjectURL(next[c.key]); urls.current.delete(next[c.key]); } const u = URL.createObjectURL(m.result.blob); urls.current.add(u); next[c.key] = u; } });
      return next;
    });
    const failed = res.filter((x) => x.status === 'failed').length;
    const cancelled = res.filter((x) => x.status === 'cancelled').length;
    setNotice(ctl.signal.aborted ? `Stopped. ${res.filter((x) => x.status === 'done').length} done; run again to finish the rest.` : failed ? `${res.length - failed} done, ${failed} could not be made. Retry them below.` : `All ${res.length} are ready.`);
    if (cancelled && !ctl.signal.aborted) setNotice('Some were cancelled. Run again to finish them.');
    setRunning(false); abort.current = null;
  }, [ready, running, valid, results, makeOne]);

  const retry = () => {
    const items = retryable(valid.map((c) => ({ key: c.key, input: c })), Object.values(results));
    void run(items.map((i) => i.input));
  };
  const redo = (c: BulkContact) => { setResults((r) => { const n = { ...r }; delete n[c.key]; return n; }); void run([c]); };

  const done = valid.filter((c) => results[c.key]?.status === 'done' && results[c.key]?.result);
  const failedCount = valid.filter((c) => results[c.key]?.status === 'failed').length;
  const nameFor = (c: BulkContact, i: number) => `${String(i + 1).padStart(3, '0')}-${safeFileName(built.get(c.key)?.data.businessName || built.get(c.key)?.data.fullName || `contact-${c.line}`)}.${EXT[format]}`;
  const manifest = (): ManifestRow[] => contacts.map((c, i) => {
    const r = results[c.key]; const b = built.get(c.key);
    const ok = r?.status === 'done' && r.result;
    const err = b?.errors[0] ?? (r?.status === 'failed' ? r.error : '');
    return { line: c.line, name: b?.data.fullName ?? '', business: b?.data.businessName ?? '', file: ok ? nameFor(c, i) : '', status: ok ? 'done' : r?.status ?? 'not run', note: err || (ok ? r.result?.note ?? '' : ''), width: ok ? r.result?.width : undefined, height: ok ? r.result?.height : undefined, bytes: ok ? r.result?.bytes : undefined, landing: b?.data.landingUrl, template: custom ? `Your template: ${custom.name}` : template?.name };
  });
  const downloadZip = async () => {
    const files = contacts.flatMap((c, i) => { const r = results[c.key]; return r?.status === 'done' && r.result ? [{ name: nameFor(c, i), data: r.result.blob }] : []; });
    files.push({ name: 'manifest.csv', data: new Blob([manifestCsv(manifest())], { type: 'text/csv' }) });
    try { save(await createZipBlob(files), 'personalized-thumbnails.zip'); }
    catch (e) { setNotice(e instanceof Error ? e.message : 'The zip could not be made. Try a smaller list.'); }
  };

  const onFile = async (f: File | undefined) => {
    if (!f) return;
    if (f.size > 5 * 1024 * 1024) { setNotice('That file is larger than 5 MB. Split it into smaller lists.'); return; }
    load(await f.text());
  };

  return (
    <div className="space-y-3" data-testid="bulk-panel">
      <p className="text-[10px] text-white/45">Free: every thumbnail is drawn in your browser, one list in, one picture per contact out. No AI credits.<Hint tip={{ title: 'Bulk thumbnails', body: 'Paste or upload a list with one contact per row. The layout you picked in Personalize is applied to each contact with their own name, logo and pictures. Nothing is made up: a missing logo or screenshot is simply left out of that thumbnail.' }} /></p>
      {!ready && <p role="status" className="rounded-lg p-2 text-[11px] text-amber-200" style={{ background: 'rgba(245,158,11,0.08)', border: '1px solid rgba(245,158,11,0.25)' }}>Pick a layout in Personalize first; bulk uses that layout for every contact.</p>}
      {kept && table.length < 2 && (
        <div role="status" data-testid="bulk-resume" className="flex flex-wrap items-center gap-2 rounded-lg p-2 text-[11px]" style={{ background: 'rgba(217,255,0,0.06)', border: '1px solid rgba(217,255,0,0.25)' }}>
          {(() => { const total = Math.max(0, parseTable(kept.text).length - 1 - kept.removed.length); const pr = jobProgress(kept, total); return <span className="text-white/80">Unfinished batch from {new Date(kept.updatedAt).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}: {pr.done} of {total} made{pr.failed ? `, ${pr.failed} failed` : ''}.</span>; })()}
          {kept.templateId.startsWith('custom:') && !kept.custom
            ? <span data-testid="bulk-resume-broken" className="w-full text-amber-200">The copy of your template &ldquo;{kept.templateId.slice(7)}&rdquo; stored with this batch is damaged, so it cannot be finished. Discard it and start a new batch.</span>
            : <button type="button" data-testid="bulk-resume-btn" onClick={() => void resume(kept)} className="rounded-lg px-3 py-1 font-medium" style={chip(true)}>Resume it</button>}
          <button type="button" onClick={() => { resumeToken.current += 1; void clearJob(); setKept(null); }} className="rounded-lg px-3 py-1 text-white/60 hover:bg-white/10">Discard</button>
        </div>
      )}
      {custom && <p className="text-[11px] text-white/70" data-testid="bulk-custom">Your template: <strong>{custom.name}</strong> at {custom.project.width} × {custom.project.height}{resumed ? ' (the copy this batch was started with)' : ''}. Each contact&rsquo;s own values, logo and website picture are used.</p>}
      {!custom && template && <p className="text-[11px] text-white/70">Layout: <strong>{template.name}</strong> at {width} × {height}.</p>}

      <div className="grid grid-cols-1 gap-2 rounded-lg p-2" style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.08)' }} data-testid="bulk-wording">
        <p className="text-[11px] font-semibold text-white/80">Wording for everyone<Hint tip={{ title: 'Fields in your wording', body: 'Write the headline once and drop in fields such as the first name or business name; each contact gets their own. If a contact does not have a field, that line falls back to the layout\'s own wording instead of showing a blank or a placeholder. A headline column in your list wins over this.' }} /></p>
        {([['headline', 'Headline', headRef], ['subtitle', 'Subtitle', subRef]] as const).map(([k, label, ref]) => (
          <div key={k} className="flex items-end gap-2">
            <label className="min-w-0 flex-1 text-[10px] text-white/50">{label}
              <input ref={ref} value={wording[k]} onChange={(e) => { const v = e.target.value; setWording((w) => ({ ...w, [k]: v })); setResults({}); }} placeholder={k === 'headline' ? 'A video for {{firstName}}' : 'Made for {{businessName}}'} className="mt-0.5 w-full rounded-md px-2 py-1 text-[11px]" style={inputStyle} />
            </label>
            <label className="text-[10px] text-white/50">Insert field
              <select aria-label={`Insert a field into the ${label.toLowerCase()}`} value="" onChange={(e) => { const tok = e.target.value; if (!tok) return; const el = ref.current; const cur = wording[k]; const at = el?.selectionStart ?? cur.length; setWording((w) => ({ ...w, [k]: `${cur.slice(0, at)}${tok}${cur.slice(el?.selectionEnd ?? at)}` })); setResults({}); el?.focus(); }} className="mt-0.5 block rounded-md px-1.5 py-1 text-[11px]" style={inputStyle}>
                <option value="">Choose…</option>
                {FIELD_CHOICES.map((f) => <option key={f.key} value={f.token}>{f.label}</option>)}
              </select>
            </label>
          </div>
        ))}
      </div>

      <textarea aria-label="Contact list" value={text} onChange={(e) => load(e.target.value)} placeholder={'name,business,website,logo\nPriya Nair,Nair Dental,https://nairdental.com,https://…/logo.png'} rows={4} className="w-full rounded-lg p-2 font-mono text-[11px]" style={inputStyle} />
      <div className="flex flex-wrap items-center gap-2">
        <label className="flex cursor-pointer items-center gap-1.5 rounded-lg px-3 py-1.5 text-[11px] font-medium" style={chip(false)}><Upload size={12} />Upload .csv or .tsv<input type="file" accept=".csv,.tsv,.txt,text/csv,text/tab-separated-values" className="sr-only" onChange={(e) => { void onFile(e.target.files?.[0]); e.target.value = ''; }} /></label>
        <button type="button" data-testid="bulk-load-saved" disabled={savedCount === 0} title={savedCount === 0 ? 'No contacts saved in Video Outreach yet. Add some there, or from Lead Finder, and they will show up here.' : 'Fills the list from the contacts saved in Video Outreach (including Lead Finder results you added)'} onClick={() => load(savedTable)} className="rounded-lg px-3 py-1.5 text-[11px] font-medium disabled:opacity-40" style={chip(false)}>My Outreach contacts{savedCount ? ` (${savedCount})` : ''}</button>
        <button type="button" onClick={() => save(new Blob([CSV_TEMPLATE], { type: 'text/csv' }), 'thumbnail-contacts-template.csv')} className="rounded-lg px-3 py-1.5 text-[11px]" style={chip(false)}>Download a template</button>
        <span className="text-[10px] text-white/40">Up to {MAX_BULK_ROWS} rows. Picture links must start with https://</span>
      </div>

      {headers.length > 0 && (
        <details open className="rounded-lg p-2" style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.08)' }}>
          <summary className="cursor-pointer text-[11px] font-semibold text-white/80">Match columns ({Object.values(mapping).filter(Boolean).length} of {headers.length} used)</summary>
          <div className="mt-2 grid grid-cols-2 gap-2">
            {headers.map((h) => (
              <label key={h} className="text-[10px] text-white/50">{h}
                <select value={mapping[h] ?? ''} onChange={(e) => setMapping((m) => ({ ...m, [h]: (e.target.value || null) as BulkFieldId | null }))} className="mt-0.5 w-full rounded-md px-1.5 py-1 text-[11px]" style={inputStyle}>
                  <option value="">Do not use</option>
                  {BULK_FIELDS.map((f) => <option key={f.id} value={f.id}>{f.label}</option>)}
                </select>
              </label>
            ))}
          </div>
        </details>
      )}
      {parsed.truncated && <p role="status" className="text-[10px] text-amber-200">Only the first {MAX_BULK_ROWS} rows are used.</p>}

      {contacts.length > 0 && (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <div role="radiogroup" aria-label="File format" className="flex gap-1">{FORMATS.map((f) => <button key={f.value} type="button" role="radio" aria-checked={format === f.value} onClick={() => { setFormat(f.value); setResults({}); }} className="rounded-lg px-3 py-1.5 text-[11px] font-medium" style={chip(format === f.value)}>{f.label}</button>)}</div>
            {!running
              ? <button type="button" disabled={!ready || valid.length === 0} onClick={() => void run()} className="flex h-9 items-center gap-2 rounded-xl bg-primary px-4 text-xs font-semibold disabled:opacity-50">Generate {valid.length} thumbnail{valid.length === 1 ? '' : 's'}</button>
              : <button type="button" onClick={() => abort.current?.abort()} className="flex h-9 items-center gap-2 rounded-xl px-4 text-xs font-semibold" style={chip(true)}><X size={13} />Cancel</button>}
            {failedCount > 0 && !running && <button type="button" onClick={retry} className="flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-[11px] font-medium" style={chip(false)}><RefreshCw size={12} />Retry {failedCount} failed</button>}
          </div>
          {running && <div role="progressbar" aria-valuemin={0} aria-valuemax={progress.total} aria-valuenow={progress.done} aria-label="Bulk progress" className="space-y-1"><div className="h-1.5 overflow-hidden rounded-full bg-white/10"><div className="h-full bg-primary transition-all" style={{ width: `${progress.total ? (progress.done / progress.total) * 100 : 0}%` }} /></div><p className="flex items-center gap-1.5 text-[10px] text-white/50"><Loader2 size={11} className="animate-spin" />{progress.done} of {progress.total} done</p></div>}
          {notice && <p role="status" data-testid="bulk-notice" className="text-[11px] text-emerald-300">{notice}</p>}
          {custom && customBytes > MAX_CUSTOM_BYTES && table.length >= 2 && <p role="status" data-testid="bulk-nosave" className="text-[11px] text-amber-200">This template is too large to keep for recovery, so a reload will not bring this batch back. Download your results before leaving.</p>}

          <ul className="space-y-1.5" data-testid="bulk-rows">
            {contacts.slice(0, SHOWN).map((c, i) => {
              const b = built.get(c.key); const r = results[c.key];
              const warn = [...(b?.warnings ?? []), ...(dups[c.key] ? [`Same as row ${dups[c.key]}`] : [])];
              return (
                <li key={c.key} data-testid="bulk-row" className="rounded-lg p-2 text-[11px]" style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.06)' }}>
                  <div className="flex items-center gap-2">
                    <div className="flex h-10 w-[71px] shrink-0 items-center justify-center overflow-hidden rounded bg-black/40">{previews[c.key] ? <img src={previews[c.key]} alt={`Thumbnail for ${b?.data.businessName || b?.data.fullName || `row ${c.line}`}`} className="h-full w-full object-cover" /> : r?.status === 'running' ? <Loader2 size={12} className="animate-spin text-white/50" /> : null}</div>
                    <div className="min-w-0 flex-1"><p className="truncate font-medium text-white/85">{b?.data.fullName || b?.data.businessName || `Row ${c.line}`}</p><p className="truncate text-[10px] text-white/40">{[b?.data.businessName && b?.data.fullName ? b.data.businessName : '', b?.data.domain].filter(Boolean).join(' · ') || ' '}</p></div>
                    <span data-testid="bulk-status" className="shrink-0 text-[10px]">{b?.errors.length ? <span className="text-red-300">Needs a name</span> : r?.status === 'done' ? <span className="flex items-center gap-1 text-emerald-300"><CheckCircle2 size={11} />Done</span> : r?.status === 'failed' ? <span className="text-red-300">Failed</span> : r?.status === 'cancelled' ? <span className="text-amber-200">Stopped</span> : r?.status === 'running' ? <span className="text-white/50">Making…</span> : <span className="text-white/35">Waiting</span>}</span>
                    <button type="button" onClick={() => setEditing(editing === c.key ? null : c.key)} className="shrink-0 text-[10px] underline text-white/50">Edit</button>
                    {r?.status === 'done' && !running && <>
                      <button type="button" aria-label="Download this thumbnail" onClick={() => r.result && save(r.result.blob, nameFor(c, i))} className="shrink-0 text-white/60"><Download size={13} /></button>
                      <button type="button" aria-label="Make this one again" onClick={() => redo(c)} className="shrink-0 text-white/60"><RefreshCw size={12} /></button></>}
                    <button type="button" aria-label="Leave this contact out" onClick={() => setRemoved((s) => new Set(s).add(c.key))} className="shrink-0 text-white/40"><X size={12} /></button>
                  </div>
                  {(r?.status === 'failed' && r.error) && <p className="mt-1 flex items-start gap-1.5 text-[10px] text-red-200"><AlertCircle size={11} className="mt-0.5 shrink-0" />{r.error}</p>}
                  {(warn.length > 0 || (r?.status === 'done' && r.result?.note)) && <p className="mt-1 text-[10px] text-amber-200/80">{[...warn, ...(r?.status === 'done' && r.result?.note && !warn.length ? [r.result.note] : [])].join('; ')}</p>}
                  {editing === c.key && (
                    <div className="mt-2 grid grid-cols-2 gap-2">{OVERRIDES.map((f) => <label key={f} className="text-[10px] text-white/50">{BULK_FIELDS.find((x) => x.id === f)?.label}<input value={c.values[f] ?? ''} onChange={(e) => { const v = e.target.value; setOverrides((o) => ({ ...o, [c.key]: { ...o[c.key], [f]: v } })); setResults((rs) => { const n = { ...rs }; delete n[c.key]; return n; }); }} className="mt-0.5 w-full rounded-md px-1.5 py-1 text-[11px]" style={inputStyle} /></label>)}</div>
                  )}
                </li>
              );
            })}
          </ul>
          {contacts.length > SHOWN && <p className="text-[10px] text-white/40">Showing the first {SHOWN} of {contacts.length}. All of them are generated and included in the download.</p>}

          <div className="flex flex-wrap items-center gap-2">
            <button type="button" disabled={running || done.length === 0} onClick={() => void downloadZip()} className="flex h-9 items-center gap-2 rounded-xl bg-primary px-4 text-xs font-semibold disabled:opacity-50"><Download size={13} />Download .zip ({done.length})</button>
            <button type="button" disabled={running || contacts.every((c) => !results[c.key])} onClick={() => save(new Blob([manifestCsv(manifest())], { type: 'text/csv' }), 'thumbnails-manifest.csv')} className="rounded-lg px-3 py-1.5 text-[11px]" style={chip(false)}>Download manifest .csv</button>
          </div>
          <p className="text-[10px] text-white/35">The zip holds one picture per contact plus manifest.csv (file, status, size and notes). It is built in this browser, so very large batches can be downloaded in smaller lists.</p>
        </>
      )}
    </div>
  );
}
