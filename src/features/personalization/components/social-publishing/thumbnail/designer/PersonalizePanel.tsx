'use client';

import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { Search, Sparkles, Star, Upload } from 'lucide-react';
import { type DesignProject, type Measure } from './model';
import { renderProject, type DrawableImage } from './render';
import { useTemplateFonts } from './personalized/useTemplateFonts';
import { ensureTemplateFonts, templateFontsLoaded } from './personalized/templateFonts';
import { fileToDataUrl, loadImage, naturalSize } from './designerAssets';
import { PUBLIC_DOWNLOAD_ROUTE, downloadImagesForImport } from '@ohb/shared/personalization/importDownload';
import WebsitePictures, { type PictureSlot } from './WebsitePictures';
import { Hint, chip, inputStyle } from './designerUi';
import { applyBranding, BRANDING_MODES, type BrandingMode, type SenderBrand } from './personalized/branding';
import { CO_LOGO_POSITIONS, isHex, paletteFromImage, type BrandPalette, type CoLogoPos } from './personalized/brandKit';
import { deletePreset, loadPresets, savePreset, type BrandPreset } from './personalized/brandPresets';
import { BrandPaletteRow, PresetBar, shrinkLogo } from './BrandControls';
import { brandFontReady } from './personalized/brandFont';
import { type AssetRole } from './personalized/assetPrefs';
import { getFavorites, getRecent, noteRecent, toggleFavorite } from './personalized/shortlist';
import {
  CATEGORIES, SAMPLE_DATA, TEMPLATES, TIPS, type TipKey, applyBrandFont, compileThumbnail, getTemplate, loadBrandFont, makeQrDataUrl, recommendTemplates, searchTemplates, type Category, type ThumbData, type ThumbTemplate,
} from './personalized';

type PicKey = 'logoUrl' | 'screenshotUrl' | 'presenterUrl' | 'contactPhotoUrl' | 'photo' | 'senderLogoUrl';
type Pic = { src: string; w: number; h: number; img: DrawableImage };
const PIC_FIELDS: { key: PicKey; label: string; tip: TipKey }[] = [
  { key: 'screenshotUrl', label: 'Website screenshot', tip: 'screenshot' }, { key: 'presenterUrl', label: 'Presenter photo', tip: 'presenter' }, { key: 'logoUrl', label: 'Business logo', tip: 'logo' },
  { key: 'photo', label: 'Business photo', tip: 'photo' }, { key: 'contactPhotoUrl', label: 'Contact photo', tip: 'contactPhoto' },
];

type PhotoRole = 'photo' | 'product' | 'service' | 'storefront' | 'team';
/** Where a found picture can go. Each role has a real destination; the photo roles decide which photo list the layouts read. */
const FOUND_SLOTS: Array<{ key: string; label: string; role: AssetRole; suggestFor?: PictureSlot['suggestFor'] }> = [
  { key: 'logoUrl', label: 'Business logo', role: 'logo', suggestFor: ['logo'] },
  { key: 'senderLogoUrl', label: 'Your logo', role: 'sender-logo', suggestFor: ['logo'] },
  { key: 'screenshotUrl', label: 'Website screenshot', role: 'screenshot', suggestFor: ['reference', 'other'] },
  { key: 'presenterUrl', label: 'Presenter photo', role: 'presenter' },
  { key: 'contactPhotoUrl', label: 'Contact photo', role: 'contact' },
  { key: 'photo:photo', label: 'Business photo', role: 'photo' },
  { key: 'photo:product', label: 'Product photo', role: 'product', suggestFor: ['product'] },
  { key: 'photo:service', label: 'Service photo', role: 'service' },
  { key: 'photo:storefront', label: 'Storefront photo', role: 'storefront' },
  { key: 'photo:team', label: 'Team photo', role: 'team' },
];

/** Which kind of found picture usually belongs in each slot, so the likely choice is highlighted. */
const SLOT_SUGGEST: Record<PicKey, PictureSlot['suggestFor']> = { screenshotUrl: ['reference', 'other'], logoUrl: ['logo'], photo: ['product'], presenterUrl: [], contactPhotoUrl: [], senderLogoUrl: [] };

export interface PersonalizePanelProps {
  width: number;
  height: number;
  measure: Measure;
  /** Contact/business values from the Personalization Modal or Lead Finder (same schema; see personalized/data.ts toThumbData). */
  initialData?: Partial<ThumbData>;
  /** Changes whenever the project is edited elsewhere in the designer, so a template still waiting on fonts does not land over that edit. */
  editStamp?: unknown;
  onApply: (project: DesignProject, info: { template: ThumbTemplate; missing: string[]; data: ThumbData; sizes: Record<string, { w: number; h: number }>; /** True for "Apply business branding": layers the user locked must survive. */ keepLocked?: boolean }) => void;
}

function Preview({ tpl, data, width, height, measure, sizes, assets }: { tpl: ThumbTemplate; data: ThumbData; width: number; height: number; measure: Measure; sizes: Record<string, { w: number; h: number }>; assets: Record<string, DrawableImage> }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const cssW = 220;
  const pxW = 440;
  const pxH = Math.round((pxW * height) / width);
  const fonts = useTemplateFonts();
  useEffect(() => {
    const ctx = ref.current?.getContext('2d');
    if (!ctx) return;
    // The preview is the real renderer on the real compiled project; stand-ins are drawn only for pictures not supplied yet.
    const c = compileThumbnail(tpl, data, { width: pxW, height: pxH, measure, placeholders: true, assetSizes: sizes });
    renderProject(ctx, c.project, assets);
  }, [tpl, data, pxW, pxH, measure, sizes, assets, fonts]);
  return <canvas ref={ref} width={pxW} height={pxH} aria-label={`${tpl.name} preview`} className="block rounded-md" style={{ width: cssW, maxWidth: '100%', height: 'auto', aspectRatio: `${width} / ${height}`, background: '#000' }} />;
}

export default function PersonalizePanel({ width, height, measure, initialData, onApply, editStamp }: PersonalizePanelProps) {
  const [logoColorNote, setLogoColorNote] = useState<string | null>(null);
  const [brandNote, setBrandNote] = useState<string | null>(null);
  const [form, setForm] = useState({ firstName: initialData?.firstName ?? '', businessName: initialData?.businessName ?? '', website: initialData?.website ?? '', industry: initialData?.industry ?? '', offer: initialData?.offer ?? '', cta: initialData?.cta ?? '', brandColor: initialData?.brandColor ?? '', secondaryColor: initialData?.secondaryColor ?? '', accentColor: initialData?.accentColor ?? '', landingUrl: '' });
  const [qr, setQr] = useState('');
  const [mode, setMode] = useState<BrandingMode>('prospect');
  const [photoRole, setPhotoRole] = useState<PhotoRole>('photo');
  const [senderColor, setSenderColor] = useState('');
  const [senderSecond, setSenderSecond] = useState('');
  const [senderAccent, setSenderAccent] = useState('');
  const [coPos, setCoPos] = useState<CoLogoPos>('bottom-left');
  const [presets, setPresets] = useState<BrandPreset[]>(() => loadPresets());
  const [presetNote, setPresetNote] = useState<string | null>(null);
  const [paletteNote, setPaletteNote] = useState<{ them?: string; me?: string }>({});
  const [fontFamily, setFontFamily] = useState('');
  useEffect(() => {
    let live = true;
    if (!form.landingUrl.trim()) { setQr(''); return undefined; }
    void makeQrDataUrl(form.landingUrl).then((u) => { if (live) setQr(u ?? ''); }).catch(() => { if (live) setQr(''); });
    return () => { live = false; };
  }, [form.landingUrl]);
  const uploadFont = async (file: File) => {
    setError(null);
    try { setFontFamily(await loadBrandFont(file)); } catch (e) { setError(e instanceof Error ? e.message : 'That font could not be loaded.'); }
  };
  const [pics, setPics] = useState<Partial<Record<PicKey, Pic>>>({});
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<Category | 'All'>('All');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [applied, setApplied] = useState<string | null>(null);
  const [favorites, setFavorites] = useState<string[]>(() => getFavorites());
  const [recent, setRecent] = useState<string[]>(() => getRecent());
  /** Layouts come first: most people choose a look, then fill in the contact. Both views stay mounted so nothing typed is lost. */
  const [view, setView] = useState<'layouts' | 'details'>('layouts');
  const uid = useId();
  const tabId = (v: 'layouts' | 'details') => `${uid}-view-${v}`;
  const panelId = (v: 'layouts' | 'details') => `${uid}-panel-${v}`;
  const tabRefs = useRef<Record<'layouts' | 'details', HTMLButtonElement | null>>({ layouts: null, details: null });
  // WAI-ARIA tabs: Left/Right/Home/End move between the two views and focus follows.
  // In-panel buttons hide the panel that holds them, so focus moves to the tab for the view they open.
  const goTo = (v: 'layouts' | 'details') => {
    setView(v);
    setTimeout(() => tabRefs.current[v]?.focus(), 0);
  };
  const onTabKey = (e: React.KeyboardEvent) => {
    const order: Array<'layouts' | 'details'> = ['layouts', 'details'];
    const i = order.indexOf(view);
    const next = e.key === 'ArrowRight' ? order[(i + 1) % 2] : e.key === 'ArrowLeft' ? order[(i + 1) % 2] : e.key === 'Home' ? order[0] : e.key === 'End' ? order[1] : null;
    if (!next) return;
    e.preventDefault();
    setView(next);
    tabRefs.current[next]?.focus();
  };

  // Pictures that came with the business (logo, website screenshot, presenter, a product or service photo from the
  // Personalization Modal or Asset Finder) load as if uploaded. One that cannot be loaded is named, never silently dropped.
  useEffect(() => {
    if (!initialData) return undefined;
    const wanted: Array<[PicKey, string | undefined, string]> = [
      ['logoUrl', initialData.logoUrl, 'logo'], ['screenshotUrl', initialData.screenshotUrl, 'website screenshot'], ['presenterUrl', initialData.presenterUrl, 'presenter photo'],
      ['contactPhotoUrl', initialData.contactPhotoUrl, 'contact photo'], ['photo', initialData.photoUrls?.[0] || initialData.productUrls?.[0] || initialData.serviceUrls?.[0], 'business photo'],
    ];
    const todo = wanted.filter(([, src]) => !!src);
    if (!todo.length) return undefined;
    let live = true;
    void Promise.all(todo.map(async ([key, src, label]) => {
      try {
        const img = await loadImage(src as string);
        const sz = naturalSize(img);
        if (live) setPics((p) => (p[key] ? p : { ...p, [key]: { src: src as string, w: sz.w, h: sz.h, img } }));
        return null;
      } catch { return label; }
    })).then((failed) => {
      const names = failed.filter(Boolean) as string[];
      if (live && names.length) setError(`The business ${names.join(', ')} could not be loaded here (the site may not allow editing it). Upload ${names.length === 1 ? 'it' : 'them'} instead.`);
    });
    return () => { live = false; };
  }, [initialData]);

  // `blank` holds no sample values: what is applied or exported only ever carries what the user typed or uploaded.
  const buildData = useCallback((base: ThumbData, m: BrandingMode = mode, f: typeof form = form, sb: SenderBrand = { logoUrl: pics.senderLogoUrl?.src ?? '', color: senderColor, secondary: senderSecond, accent: senderAccent, logoPos: coPos }): ThumbData => {
    let domain = '';
    try { if (f.website.trim()) domain = new URL(/^[a-z]+:\/\//i.test(f.website.trim()) ? f.website.trim() : `https://${f.website.trim()}`).hostname.replace(/^www\./, ''); } catch { /* not a URL */ }
    const hex = isHex(f.brandColor) ? f.brandColor : '';
    return applyBranding({
      ...base, firstName: f.firstName.trim(), fullName: f.firstName.trim(), businessName: f.businessName.trim(), website: f.website.trim(), domain,
      industry: f.industry.trim(), offer: f.offer.trim(), cta: f.cta.trim(), brandColor: hex, secondaryColor: isHex(f.secondaryColor) ? f.secondaryColor : '', accentColor: isHex(f.accentColor) ? f.accentColor : '', brandFont: fontFamily,
      logoUrl: pics.logoUrl?.src ?? '', screenshotUrl: pics.screenshotUrl?.src ?? '', presenterUrl: pics.presenterUrl?.src ?? '', contactPhotoUrl: pics.contactPhotoUrl?.src ?? '',
      photoUrls: pics.photo && photoRole !== 'product' && photoRole !== 'service' ? [pics.photo.src] : [], productUrls: pics.photo && photoRole === 'product' ? [pics.photo.src] : [], serviceUrls: pics.photo && photoRole === 'service' ? [pics.photo.src] : [], qrUrl: qr,
    }, m, sb);
  }, [form, pics, qr, fontFamily, mode, senderColor, senderSecond, senderAccent, coPos, photoRole]);
  const blank: ThumbData = useMemo(() => ({ ...SAMPLE_DATA, isSample: false, firstName: '', lastName: '', fullName: '', businessName: '', website: '', domain: '', offer: '', cta: '', durationSeconds: null, location: '' }), []);
  const hasAny = Object.values(form).some(Boolean) || Object.keys(pics).length > 0;
  /** What is applied: only the contact's own values. */
  const data: ThumbData = useMemo(() => buildData(blank), [buildData, blank]);
  /** What the suggestions and the small previews read: the sample until something is entered. */
  const previewData: ThumbData = useMemo(() => (hasAny ? data : SAMPLE_DATA), [hasAny, data]);
  // The decoded pictures, so the small previews show what was uploaded instead of an empty frame.
  const assets = useMemo(() => Object.fromEntries(Object.values(pics).filter(Boolean).map((p) => [p!.src, p!.img])) as Record<string, DrawableImage>, [pics]);
  const sizes = useMemo(() => ({ ...Object.fromEntries(Object.values(pics).filter(Boolean).map((p) => [p!.src, { w: p!.w, h: p!.h }])), ...(qr ? { [qr]: { w: 480, h: 480 } } : {}) }), [pics, qr]);

  const list = useMemo(() => searchTemplates(query, { category }), [query, category]);
  const suggestions = useMemo(() => recommendTemplates(previewData, { aspect: width / height > 1.2 ? 'wide' : width / height < 0.8 ? 'tall' : 'square', channel: 'email' }, 4), [previewData, width, height]);
  /** The layout the three brand previews and "Apply business branding" use: the one used last, else the first suggestion. */
  const previewTpl = getTemplate(recent[0] ?? '') ?? suggestions[0]?.template ?? null;

  // The latest choice for each slot wins: a slow import must not land on top of a picture chosen after it started.
  const slotOps = useRef<Record<string, number>>({});
  const beginSlotOp = (key: PicKey) => { slotOps.current[key] = (slotOps.current[key] ?? 0) + 1; return slotOps.current[key]; };

  const upload = async (key: PicKey, file: File) => {
    setError(null);
    if (key === 'photo') setPhotoRole('photo');
    const mine = beginSlotOp(key);
    try {
      if (!/^image\/(png|jpe?g|webp)$/.test(file.type)) throw new Error('Use a PNG, JPEG or WebP picture.');
      const src = await fileToDataUrl(file);
      const img = await loadImage(src);
      const s = naturalSize(img);
      if (slotOps.current[key] !== mine) return;
      setPics((p) => ({ ...p, [key]: { src, w: s.w, h: s.h, img } }));
    } catch (e) { setError(e instanceof Error ? e.message : 'That picture could not be used.'); }
  };

  /**
   * Brings a found picture (a website image or one from the asset library) into a slot. It must be safe to export: a picture
   * the browser can read is used as it is; one the site will not share with the browser comes through the app's own
   * download route (the same one the Personalization Modal uses, which refuses private addresses) as a copy.
   */
  const useFoundPicture = async (url: string, key: PicKey) => {
    const label = PIC_FIELDS.find((f) => f.key === key)?.label.toLowerCase() ?? 'picture';
    const mine = beginSlotOp(key);
    let src = url;
    let img: Awaited<ReturnType<typeof loadImage>>;
    try {
      img = await loadImage(url);
    } catch {
      const out = await downloadImagesForImport([url]);
      // A copy from the public (signed-out) route is for the session only: it must not end up inside a saved design.
      const copy = out.results.find((r) => r.ok !== false && r.dataUrl && r.route !== PUBLIC_DOWNLOAD_ROUTE)?.dataUrl;
      if (!copy) throw new Error(`That picture could not be brought in as the ${label} (the site may not share it, or no copy could be made that is safe to save). Upload it instead.`);
      src = copy;
      img = await loadImage(copy);
    }
    if (slotOps.current[key] !== mine) throw new Error(`A newer picture was chosen for the ${label}, so this one was not used.`);
    const s = naturalSize(img);
    setPics((p) => ({ ...p, [key]: { src, w: s.w, h: s.h, img } }));
  };

  /** Text is fitted with the template's own fonts, so wait for them if they are still loading. */
  const applyId = useRef(0);
  const pendingApply = useRef(false);
  const apply = (tpl: ThumbTemplate) => {
    const mine = ++applyId.current;
    if (templateFontsLoaded() || typeof FontFace === 'undefined') { pendingApply.current = false; applyNow(tpl); return; }
    // A newer click, or a change to the size, replaces this one: it must not land late and overwrite what was done since.
    pendingApply.current = true;
    void ensureTemplateFonts().then(() => { if (applyId.current === mine) { pendingApply.current = false; applyNow(tpl); } });
  };
  // Any later change (size, the fields, pictures or QR here, or an edit made in the editor) replaces a template still waiting on fonts. Say so, so the click does not look ignored.
  useEffect(() => {
    applyId.current += 1;
    if (pendingApply.current) { pendingApply.current = false; setNotice('You changed something while the template was loading, so it was not applied. Pick it again.'); }
  }, [width, height, form, pics, qr, fontFamily, editStamp]);
  const applyNow = (tpl: ThumbTemplate, opts: { data?: ThumbData; keepLocked?: boolean } = {}) => {
    setRecent(noteRecent(tpl.id));
    if (!form.firstName.trim() && !form.businessName.trim()) { setNotice('Add a first name or business name under Contact details to personalize this. Without them the thumbnail keeps a general wording.'); } else setNotice(null);
    const used: ThumbData = { ...(opts.data ?? data), isSample: false };
    const c = compileThumbnail(tpl, used, { width, height, measure, assetSizes: sizes });
    onApply(applyBrandFont(c.project, fontFamily), { template: tpl, missing: c.missing, data: used, sizes, ...(opts.keepLocked ? { keepLocked: true } : {}) });
    setApplied(`${tpl.name} applied.${c.missing.length ? ` Not on it yet: ${c.missing.map((m) => (m === 'screenshot' ? 'website screenshot' : m === 'contact' ? 'contact photo' : m)).join(', ')} (add it under Contact details and apply again).` : ''}`);
  };

  /** Fills the three colours of one side from its logo. Returns what was found, or says why nothing was. */
  const colorsFromLogo = async (side: 'them' | 'me'): Promise<BrandPalette | null> => {
    const pic = side === 'me' ? pics.senderLogoUrl : pics.logoUrl;
    if (!pic) return null;
    let found: ReturnType<typeof paletteFromImage> = null;
    try { found = paletteFromImage(await loadImage(pic.src)); } catch { found = null; }
    if (!found) { setPaletteNote((n) => ({ ...n, [side]: 'No colour could be read from this logo (it may be grey, or the site does not let the browser read it). Pick the colours by hand.' })); return null; }
    const made = [found.derived.secondary ? 'second' : '', found.derived.accent ? 'accent' : ''].filter(Boolean);
    setPaletteNote((n) => ({ ...n, [side]: made.length ? `The logo has fewer colours, so the ${made.join(' and ')} colour ${made.length > 1 ? 'were' : 'was'} made from the main one. Change ${made.length > 1 ? 'them' : 'it'} if you like.` : null }));
    return { primary: found.primary, secondary: found.secondary, accent: found.accent };
  };
  const setThem = (c: Partial<BrandPalette>) => setForm((f) => ({ ...f, brandColor: c.primary ?? '', secondaryColor: c.secondary ?? '', accentColor: c.accent ?? '' }));
  const setMe = (c: Partial<BrandPalette>) => { setSenderColor(c.primary ?? ''); setSenderSecond(c.secondary ?? ''); setSenderAccent(c.accent ?? ''); };

  /**
   * One click: take the colours from the logo when none are set, load the brand font, then redraw the layout that was last used
   * with the chosen brand. Layers the user locked are kept; Ctrl+Z in the editor undoes it, like any other change.
   */
  const applyBusinessBranding = async () => {
    setError(null); setBrandNote(null);
    const tpl = getTemplate(recent[0] ?? '') ?? suggestions[0]?.template;
    if (!tpl) { setBrandNote('Pick a layout first, then apply the branding.'); return; }
    const mine = mode === 'sender';
    const anything = mine ? pics.senderLogoUrl || isHex(senderColor) : mode === 'both' ? pics.logoUrl || isHex(form.brandColor) || pics.senderLogoUrl || isHex(senderColor) : pics.logoUrl || isHex(form.brandColor);
    if (!anything) { setBrandNote(mine ? 'Upload your logo or choose your colours first.' : 'Upload the business logo or choose a brand colour first.'); return; }
    let nextForm = form;
    let nextSender: SenderBrand = { logoUrl: pics.senderLogoUrl?.src ?? '', color: senderColor, secondary: senderSecond, accent: senderAccent, logoPos: coPos };
    if (mine ? !isHex(senderColor) && pics.senderLogoUrl : mode !== 'sender' && !isHex(form.brandColor) && pics.logoUrl) {
      const found = await colorsFromLogo(mine ? 'me' : 'them');
      if (found && mine) { nextSender = { ...nextSender, color: found.primary, secondary: nextSender.secondary || found.secondary, accent: nextSender.accent || found.accent }; setMe({ primary: nextSender.color, secondary: nextSender.secondary, accent: nextSender.accent }); }
      else if (found) { nextForm = { ...form, brandColor: found.primary, secondaryColor: form.secondaryColor || found.secondary, accentColor: form.accentColor || found.accent }; setThem({ primary: nextForm.brandColor, secondary: nextForm.secondaryColor, accent: nextForm.accentColor }); }
    }
    if (fontFamily) await brandFontReady(fontFamily);
    applyNow(tpl, { data: buildData(blank, mode, nextForm, nextSender), keepLocked: true });
    setBrandNote(`Branding applied to ${tpl.name}. Locked layers were kept; Ctrl+Z undoes it.`);
  };

  const saveBrandPreset = async (name: string) => {
    setError(null); setPresetNote(null);
    try {
      let logo = '';
      let shrunk = true;
      if (pics.senderLogoUrl) { logo = await shrinkLogo(pics.senderLogoUrl.src).catch(() => ''); shrunk = !!logo; }
      setPresets(savePreset({ name, mode, logo, primary: isHex(senderColor) ? senderColor : '', secondary: isHex(senderSecond) ? senderSecond : '', accent: isHex(senderAccent) ? senderAccent : '', logoPos: coPos, fontFamily: /^Brand /.test(fontFamily) ? fontFamily : '' }));
      setPresetNote(`Saved “${name}”.${shrunk ? '' : ' The logo could not be kept (it is too large or the browser will not read it), so upload it again next time.'}${/^Brand /.test(fontFamily) ? ' The font name is kept, not the font file.' : ''}`);
    } catch (e) { setError(e instanceof Error ? e.message : 'The preset could not be saved.'); }
  };
  const usePreset = async (p: BrandPreset) => {
    setError(null); setPresetNote(null);
    setMode(p.mode); setMe({ primary: p.primary, secondary: p.secondary, accent: p.accent }); setCoPos(p.logoPos);
    if (p.logo) {
      try { const img = await loadImage(p.logo); const sz = naturalSize(img); setPics((x) => ({ ...x, senderLogoUrl: { src: p.logo, w: sz.w, h: sz.h, img } })); } catch { setError('The saved logo could not be opened. Upload it again.'); }
    } else setPics((x) => { const { senderLogoUrl: _gone, ...rest } = x; return rest; });
    let fontNote = '';
    if (p.fontFamily) {
      const there = typeof document !== 'undefined' && document.fonts && Array.from(document.fonts).some((f) => f.family.replace(/["']/g, '') === p.fontFamily);
      if (there) setFontFamily(p.fontFamily); else fontNote = ` Its font (${p.fontFamily.replace(/^Brand /, '')}) is not loaded: upload the font file again to use it.`;
    }
    setPresetNote(`“${p.name}” is ready. Press Apply business branding to put it on the layout.${fontNote}`);
  };

  const field = (label: string, key: keyof typeof form, ph: string, tip?: TipKey) => (
    <div className="relative">
      <label className="block text-[10px] text-white/50">{label}
        <input value={form[key]} onChange={(e) => setForm((f) => ({ ...f, [key]: e.target.value }))} placeholder={ph} maxLength={120} className="mt-0.5 w-full rounded-lg px-2 py-1.5 text-[11px]" style={inputStyle} />
      </label>
      {tip && <span className="absolute right-0 top-0"><Hint tip={TIPS[tip]} /></span>}
    </div>
  );
  const card = (tpl: ThumbTemplate, why?: string[], keyPrefix = '') => (
    <div key={`${keyPrefix}${tpl.id}`} className="relative">
    <button type="button" onClick={() => apply(tpl)} aria-label={`Use ${tpl.name}`} title={why?.length ? `${tpl.description} (${why.join(', ')})` : tpl.description} data-testid={`ptemplate-${tpl.id}`} className="w-full rounded-lg p-1.5 text-left transition-colors hover:bg-white/5" style={{ border: '1px solid rgba(255,255,255,0.08)' }}>
      <Preview tpl={tpl} data={previewData} width={width} height={height} measure={measure} sizes={sizes} assets={assets} />
      <span className="mt-1 block truncate text-[11px] font-medium text-white/85">{tpl.number}. {tpl.name}</span>
      {why?.length ? <span className="block truncate text-[10px] text-white/45">{why.join(' · ')}</span> : null}
    </button>
    <button type="button" aria-pressed={favorites.includes(tpl.id)} aria-label={favorites.includes(tpl.id) ? `Remove ${tpl.name} from favorites` : `Add ${tpl.name} to favorites`} title={favorites.includes(tpl.id) ? 'Remove from favorites' : 'Add to favorites'} data-testid={`favorite-${tpl.id}`} onClick={() => setFavorites(toggleFavorite(tpl.id))} className="absolute right-2.5 top-2.5 flex h-6 w-6 items-center justify-center rounded-full" style={{ background: 'rgba(0,0,0,0.55)', color: favorites.includes(tpl.id) ? '#d9ff00' : 'rgba(255,255,255,0.7)' }}><Star size={12} fill={favorites.includes(tpl.id) ? 'currentColor' : 'none'} /></button>
    </div>
  );

  return (
    <div className="space-y-3" data-testid="personalize-panel">
      <p className="text-[10px] text-white/45">Free: drawn in your browser, no AI credits.<Hint tip={TIPS.tooltipHelp} /></p>
      <div role="tablist" aria-label="Personalize" className="flex gap-1">
        <button type="button" role="tab" ref={(el) => { tabRefs.current.layouts = el; }} id={tabId('layouts')} aria-controls={panelId('layouts')} tabIndex={view === 'layouts' ? 0 : -1} aria-selected={view === 'layouts'} onKeyDown={onTabKey} onClick={() => setView('layouts')} className="flex-1 rounded-lg px-2 py-1.5 text-[11px] font-medium" style={chip(view === 'layouts')}>1. Choose a layout</button>
        <button type="button" role="tab" ref={(el) => { tabRefs.current.details = el; }} id={tabId('details')} aria-controls={panelId('details')} tabIndex={view === 'details' ? 0 : -1} aria-selected={view === 'details'} onKeyDown={onTabKey} onClick={() => setView('details')} className="flex-1 rounded-lg px-2 py-1.5 text-[11px] font-medium" style={chip(view === 'details')}>2. Contact details{hasAny ? ` · ${Object.values(form).filter(Boolean).length + Object.keys(pics).length} added` : ''}</button>
      </div>
      {error && <p role="alert" className="rounded-lg p-2 text-[11px] text-red-200" style={{ background: 'rgba(248,113,113,0.08)', border: '1px solid rgba(248,113,113,0.25)' }}>{error}</p>}
      {notice && <p role="status" className="text-[10px] text-amber-200">{notice} <button type="button" onClick={() => goTo('details')} className="underline">Add details</button></p>}
      {applied && <p role="status" data-testid="personalize-applied" className="text-[10px] text-emerald-300">{applied}</p>}

      <div role="tabpanel" id={panelId('layouts')} aria-labelledby={tabId('layouts')} hidden={view !== 'layouts'} className="space-y-2">
        {!hasAny && <p className="text-[10px] text-white/45">Previews use sample details. <button type="button" onClick={() => goTo('details')} className="underline">Add your contact</button> to see their name, logo and website on each layout.</p>}
        <div className="space-y-1.5">
        <div className="relative mb-2"><Search size={12} className="absolute left-2 top-2 text-white/40" /><input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search: restaurant, website, offer…" aria-label="Search templates" className="w-full rounded-lg py-1.5 pl-7 pr-2 text-[11px]" style={inputStyle} /></div>
        <div className="mb-2 flex flex-wrap gap-1" role="radiogroup" aria-label="Template category">
          {(['All', ...CATEGORIES] as const).map((c) => <button key={c} type="button" role="radio" aria-checked={category === c} onClick={() => setCategory(c)} className="rounded-full px-2 py-0.5 text-[10px]" style={chip(category === c)}>{c}</button>)}
        </div>
        </div>
        <div className="max-h-[max(18rem,calc(100vh-25rem))] space-y-3 overflow-y-auto pr-1" data-testid="template-scroll">
          {!query.trim() && category === 'All' && favorites.length > 0 && (
            <div data-testid="favorite-templates">
              <h4 className="mb-1.5 flex items-center gap-1 text-[11px] font-semibold text-white/80"><Star size={12} />Your favorites</h4>
              <div className="grid grid-cols-2 gap-2">{favorites.map((id) => TEMPLATES.find((t) => t.id === id)).filter((t): t is ThumbTemplate => !!t).map((t) => card(t, undefined, 'fav-'))}</div>
            </div>
          )}
          {!query.trim() && category === 'All' && recent.length > 0 && (
            <div data-testid="recent-templates">
              <h4 className="mb-1.5 text-[11px] font-semibold text-white/80">Recently used</h4>
              <div className="grid grid-cols-2 gap-2">{recent.map((id) => TEMPLATES.find((t) => t.id === id)).filter((t): t is ThumbTemplate => !!t).map((t) => card(t, undefined, 'rec-'))}</div>
            </div>
          )}
          {!query.trim() && category === 'All' && (
            <div>
              <h4 className="mb-1.5 flex items-center gap-1 text-[11px] font-semibold text-white/80"><Sparkles size={12} />Suggested for this contact<Hint tip={TIPS.suggestions} /></h4>
              <div className="grid grid-cols-2 gap-2">{suggestions.map((r) => card(r.template, r.reasons))}</div>
              <p className="mt-1 text-[10px] text-white/40">Picked by simple rules from the industry and the pictures you have. Not AI.</p>
            </div>
          )}
          <div>
            <h4 className="mb-1.5 text-[11px] font-semibold text-white/80">{query.trim() || category !== 'All' ? `${list.length} matching layout${list.length === 1 ? '' : 's'}` : 'All 30 templates'}<Hint tip={TIPS.templates} /></h4>
          {list.length === 0 ? <p className="text-[11px] text-white/45">No template matches &ldquo;{query}&rdquo;. Try a shorter word, or choose All.</p> : <div className="grid grid-cols-2 gap-2" data-testid="template-grid">{list.map((t) => card(t))}</div>}
          </div>
        </div>
      </div>

      <div role="tabpanel" id={panelId('details')} aria-labelledby={tabId('details')} hidden={view !== 'details'} className="space-y-3">
        <p className="text-[10px] text-white/45">Fill in what you know; anything left empty is simply left off, never invented.</p>
      <div className="grid grid-cols-2 gap-2">
        {field('First name', 'firstName', 'e.g. Priya', 'firstName')}
        {field('Business name', 'businessName', 'e.g. Nair Dental', 'businessName')}
        {field('Website', 'website', 'nairdental.com', 'website')}
        {field('Industry', 'industry', 'e.g. dental, restaurant', 'industry')}
        {field('Offer', 'offer', 'e.g. Free first consult', 'offer')}
        {field('Call to action', 'cta', 'e.g. Watch your video', 'cta')}
        {field('Landing page link (makes a QR code)', 'landingUrl', 'https://…', 'landingUrl')}
        <div className="col-span-full">
          <BrandPaletteRow testid="brand" label="Their brand colours" value={{ primary: form.brandColor, secondary: form.secondaryColor, accent: form.accentColor }} onChange={setThem} hasLogo={!!pics.logoUrl}
            onFromLogo={() => { void colorsFromLogo('them').then((c) => { if (c) setThem(c); }); }} note={paletteNote.them} />
          {!form.brandColor && <p className="mt-1 text-[10px] text-white/40">Empty: each template keeps its own colours.</p>}
        </div>
      </div>
      <div className="space-y-1.5 rounded-xl p-2" style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.08)' }} data-testid="branding">
        <p className="text-[10px] font-bold uppercase tracking-widest text-white/30">Whose brand?</p>
        <div role="radiogroup" aria-label="Whose brand the thumbnail wears" className="flex flex-wrap gap-1">
          {BRANDING_MODES.map((m) => (
            <button key={m.id} type="button" role="radio" aria-checked={mode === m.id} data-testid={`branding-${m.id}`} title={m.help} onClick={() => setMode(m.id)} className="rounded-lg px-2 py-1 text-[11px]" style={chip(mode === m.id)}>{m.label}</button>
          ))}
        </div>
        <p className="text-[10px] text-white/45">{BRANDING_MODES.find((m) => m.id === mode)?.help}</p>
        {previewTpl && (
          <div className="grid grid-cols-3 gap-1.5" data-testid="brand-previews" aria-label={`How ${previewTpl.name} looks in each brand`}>
            {BRANDING_MODES.map((m) => (
              <button key={m.id} type="button" data-testid={`brand-preview-${m.id}`} aria-pressed={mode === m.id} onClick={() => setMode(m.id)} className="space-y-0.5 rounded-lg p-1 text-left" style={{ border: `1px solid ${mode === m.id ? 'rgba(217,255,0,0.5)' : 'rgba(255,255,255,0.08)'}`, background: mode === m.id ? 'rgba(217,255,0,0.06)' : 'transparent' }}>
                <Preview tpl={previewTpl} data={buildData(hasAny ? blank : SAMPLE_DATA, m)} width={width} height={height} measure={measure} sizes={sizes} assets={assets} />
                <span className="block text-center text-[10px] text-white/60">{m.label}</span>
              </button>
            ))}
          </div>
        )}
        {mode !== 'prospect' && (
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-end gap-1.5">
              <label className="flex cursor-pointer items-center gap-1.5 rounded-lg px-2 py-1.5 text-[10px] text-white/70 hover:bg-white/10 focus-within:ring-2 focus-within:ring-[#d9ff00]" style={{ background: 'rgba(255,255,255,0.04)' }}>
                <Upload size={11} />{pics.senderLogoUrl ? 'Your logo ✓' : 'Your logo'}
                <input type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" aria-label="Upload your logo" onChange={(e) => { const file = e.target.files?.[0]; if (file) void upload('senderLogoUrl', file); e.target.value = ''; }} />
              </label>
              {mode === 'both' && (
                <label className="block text-[10px] text-white/50"><span className="flex items-center gap-1">Logo corner<Hint tip={TIPS.logoCorner} /></span>
                  <select value={coPos} onChange={(e) => setCoPos(e.target.value as CoLogoPos)} aria-label="Corner for your logo" data-testid="logo-corner" className="mt-0.5 rounded-lg px-2 py-1 text-[11px]" style={inputStyle}>
                    {CO_LOGO_POSITIONS.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
                  </select>
                </label>
              )}
            </div>
            <BrandPaletteRow testid="sender-brand" label="Your brand colours" value={{ primary: senderColor, secondary: senderSecond, accent: senderAccent }} onChange={setMe} hasLogo={!!pics.senderLogoUrl}
              onFromLogo={() => { void colorsFromLogo('me').then((c) => { if (c) setMe(c); }); }} note={paletteNote.me} />
          </div>
        )}
        <PresetBar presets={presets} onSave={saveBrandPreset} onApply={(pr) => { void usePreset(pr); }} onDelete={(pr) => { try { setPresets(deletePreset(pr.id)); setPresetNote(`Deleted “${pr.name}”.`); } catch (e) { setError(e instanceof Error ? e.message : 'Could not delete.'); } }} note={presetNote} />
        <button type="button" data-testid="apply-branding" onClick={() => { void applyBusinessBranding().catch(() => setBrandNote('The logo could not be read, so the colour was not changed.')); }} className="rounded-lg px-2 py-1.5 text-[11px] font-medium" style={chip(true)}>Apply business branding</button>
        {brandNote && <p role="status" data-testid="branding-note" className="text-[10px] text-emerald-300">{brandNote}</p>}
      </div>
      <WebsitePictures website={form.website} slots={FOUND_SLOTS.map((f) => ({ key: f.key, label: f.label, role: f.role, filled: !!pics[f.key.split(':')[0] as PicKey], suggestFor: f.suggestFor }))} onUse={(url, key) => { const [pk, role] = key.split(':'); setPhotoRole((role as PhotoRole) || 'photo'); return useFoundPicture(url, pk as PicKey); }} />
      <div className="flex flex-wrap gap-1.5">
        <label className="flex cursor-pointer items-center gap-1.5 self-end rounded-lg px-2 py-1.5 text-[10px] text-white/70 hover:bg-white/10" style={{ background: 'rgba(255,255,255,0.04)', border: `1px solid ${fontFamily ? 'rgba(217,255,0,0.35)' : 'rgba(255,255,255,0.08)'}` }}>
          <Upload size={11} />{fontFamily ? 'Brand font ✓' : 'Brand font'}
          <input type="file" accept=".woff,.woff2,.ttf,.otf" className="sr-only" aria-label="Upload brand font" onChange={(e) => { const file = e.target.files?.[0]; if (file) void uploadFont(file); e.target.value = ''; }} />
        </label>
        <span className="self-end pb-1.5"><Hint tip={TIPS.brandFont} /></span>
        {PIC_FIELDS.map((f) => (
          <span key={f.key} className="inline-flex items-center">
          <label className="flex cursor-pointer items-center gap-1.5 rounded-lg px-2 py-1.5 text-[10px] text-white/70 hover:bg-white/10 focus-within:ring-2 focus-within:ring-[#d9ff00]" style={{ background: 'rgba(255,255,255,0.04)', border: `1px solid ${pics[f.key] ? 'rgba(217,255,0,0.35)' : 'rgba(255,255,255,0.08)'}` }}>
            <Upload size={11} />{pics[f.key] ? `${f.label} ✓` : f.label}
            <input type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" aria-label={`Upload ${f.label.toLowerCase()}`} onChange={(e) => { const file = e.target.files?.[0]; if (file) void upload(f.key, file); e.target.value = ''; }} />
          </label>
          <Hint tip={TIPS[f.tip]} />
          </span>
        ))}
      </div>

        <button type="button" onClick={() => goTo('layouts')} className="rounded-lg px-3 py-1.5 text-[11px] font-medium" style={chip(true)}>Back to layouts</button>
      </div>
    </div>
  );
}
