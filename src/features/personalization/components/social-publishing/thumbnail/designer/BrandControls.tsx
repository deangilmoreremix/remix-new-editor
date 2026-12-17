'use client';

import React, { useState } from 'react';
import { Trash2 } from 'lucide-react';
import { Hint, chip, inputStyle } from './designerUi';
import { loadImage } from './designerAssets';
import { MAX_LOGO_CHARS, type BrandPreset } from './personalized/brandPresets';
import { contrastRatio } from './model';
import { isHex, readableInk, type BrandPalette } from './personalized/brandKit';
import { TIPS } from './personalized';

/** Shrinks a logo to a small PNG data URL that is safe to keep in this browser. Returns '' when it cannot be read. */
export async function shrinkLogo(src: string): Promise<string> {
  if (!src) return '';
  const img = await loadImage(src);
  const w0 = (img as { naturalWidth?: number; width: number }).naturalWidth || (img as { width: number }).width;
  const h0 = (img as { naturalHeight?: number; height: number }).naturalHeight || (img as { height: number }).height;
  if (!w0 || !h0) return '';
  for (const max of [256, 192, 128, 96]) {
    const k = Math.min(1, max / Math.max(w0, h0));
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(w0 * k)); c.height = Math.max(1, Math.round(h0 * k));
    const ctx = c.getContext('2d');
    if (!ctx) return '';
    ctx.drawImage(img as CanvasImageSource, 0, 0, c.width, c.height);
    let url = '';
    try { url = c.toDataURL('image/png'); } catch { return ''; }
    if (url.length <= MAX_LOGO_CHARS) return url;
  }
  return '';
}

const swatch = (c: string) => (isHex(c) ? c : 'transparent');

/** Main, second and accent colour pickers for one brand, with a live "how readable is the text on this" line. */
export function BrandPaletteRow({ testid, label, value, onChange, onFromLogo, hasLogo, note }: {
  testid: string; label: string; value: Partial<BrandPalette>; onChange: (next: Partial<BrandPalette>) => void; onFromLogo?: () => void; hasLogo: boolean; note?: string | null;
}) {
  const set = (k: keyof BrandPalette) => (e: React.ChangeEvent<HTMLInputElement>) => onChange({ ...value, [k]: e.target.value });
  const main = value.primary ?? '';
  const ink = readableInk(main || '#000000');
  const ratio = isHex(main) ? contrastRatio(ink, main) : null;
  const pick = (k: keyof BrandPalette, text: string, fallback: string) => (
    <label className="block text-[10px] text-white/50">{text}
      <input type="color" data-testid={`${testid}-${k}`} value={isHex(value[k] ?? '') ? (value[k] as string) : fallback} onChange={set(k)} aria-label={`${label} ${text.toLowerCase()}`} className="mt-0.5 block h-7 w-full rounded-lg" />
    </label>
  );
  return (
    <div className="space-y-1" data-testid={testid}>
      <div className="flex items-center gap-1 text-[10px] text-white/50"><span>{label}</span><Hint tip={TIPS.brandPalette} /></div>
      <div className="grid grid-cols-3 gap-1.5">
        {pick('primary', 'Main', '#2563eb')}
        {pick('secondary', 'Second', '#1e3a8a')}
        {pick('accent', 'Accent', '#f59e0b')}
      </div>
      <div className="flex flex-wrap items-center gap-1.5">
        {hasLogo && onFromLogo && <button type="button" data-testid={`${testid}-from-logo`} onClick={onFromLogo} className="rounded-lg px-2 py-1 text-[10px]" style={chip(false)}>Colours from logo</button>}
        {(value.primary || value.secondary || value.accent) && <button type="button" data-testid={`${testid}-clear`} onClick={() => onChange({})} className="rounded-lg px-2 py-1 text-[10px] text-white/60 hover:bg-white/10">Clear</button>}
        {ratio !== null && <span data-testid={`${testid}-ink`} className="flex items-center gap-1 text-[10px] text-white/45"><span aria-hidden className="inline-block h-3 w-3 rounded-sm" style={{ background: swatch(main), outline: '1px solid rgba(255,255,255,0.2)' }} />text on the main colour: {ink === '#ffffff' ? 'white' : 'dark'}, {ratio.toFixed(1)}:1</span>}
      </div>
      {note && <p role="status" className="text-[10px] text-amber-300">{note}</p>}
    </div>
  );
}

/** Saved brands: name the current brand and keep it, then bring it back with one click. */
export function PresetBar({ presets, onSave, onApply, onDelete, note }: {
  presets: BrandPreset[]; onSave: (name: string) => Promise<void> | void; onApply: (p: BrandPreset) => void; onDelete: (p: BrandPreset) => void; note?: string | null;
}) {
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const save = async () => { if (!name.trim() || busy) return; setBusy(true); try { await onSave(name.trim()); setName(''); } finally { setBusy(false); } };
  return (
    <div className="space-y-1" data-testid="brand-presets">
      <div className="flex items-center gap-1 text-[10px] text-white/50"><span>Saved brands</span><Hint tip={TIPS.brandPresets} /></div>
      <div className="flex gap-1.5">
        <input value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); void save(); } }} maxLength={40} placeholder="Name this brand, e.g. My agency" aria-label="Brand preset name" data-testid="preset-name" className="min-w-0 flex-1 rounded-lg px-2 py-1.5 text-[11px]" style={inputStyle} />
        <button type="button" data-testid="preset-save" disabled={!name.trim() || busy} onClick={() => void save()} className="rounded-lg px-2 py-1.5 text-[11px] disabled:opacity-50" style={chip(true)}>Save brand</button>
      </div>
      {presets.length === 0
        ? <p className="text-[10px] text-white/40">Nothing saved yet. Set your logo and colours above, name them, and press Save.</p>
        : <ul className="flex flex-wrap gap-1" data-testid="preset-list">
          {presets.map((p) => (
            <li key={p.id} className="flex items-center overflow-hidden rounded-lg" style={chip(false)}>
              <button type="button" data-testid="preset-apply" title={`Use ${p.name}`} onClick={() => onApply(p)} className="flex items-center gap-1.5 px-2 py-1 text-[11px]">
                <span aria-hidden className="flex">{[p.primary, p.secondary, p.accent].map((c, i) => <span key={i} className="inline-block h-3 w-3 first:rounded-l-sm last:rounded-r-sm" style={{ background: swatch(c) }} />)}</span>{p.name}
              </button>
              <button type="button" aria-label={`Delete ${p.name}`} data-testid="preset-delete" onClick={() => onDelete(p)} className="px-1.5 py-1 text-white/50 hover:bg-white/10 hover:text-white"><Trash2 size={11} /></button>
            </li>
          ))}
        </ul>}
      {note && <p role="status" data-testid="preset-note" className="text-[10px] text-emerald-300">{note}</p>}
    </div>
  );
}
