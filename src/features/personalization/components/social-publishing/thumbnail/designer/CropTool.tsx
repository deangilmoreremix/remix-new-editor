'use client';

import React, { useEffect, useRef, useState } from 'react';
import { Check, X } from 'lucide-react';
import { chip } from './designerUi';
import { ASPECTS, MAX_ZOOM, MIN_ZOOM, cropRect, dragView, outputSize, type CropView } from './cropMath';
import type { DrawableImage } from './render';

interface Props {
  /** A picture the browser may read back (a safe copy). */
  image: DrawableImage;
  width: number;
  height: number;
  label: string;
  /** The cropped picture as a data URL, ready to place. */
  onDone: (dataUrl: string) => void;
  onCancel: () => void;
}

const PREVIEW_W = 240;

/** Crop and reposition one picture before it is placed: pick a shape, zoom and drag. Nothing is uploaded. */
export default function CropTool({ image, width, height, label, onDone, onCancel }: Props) {
  const [view, setView] = useState<CropView>({ aspect: null, zoom: 1, cx: 0.5, cy: 0.5 });
  const [aspectId, setAspectId] = useState('original');
  const canvas = useRef<HTMLCanvasElement>(null);
  const drag = useRef<{ x: number; y: number } | null>(null);
  const rect = cropRect(width, height, view);
  const prevH = Math.round(PREVIEW_W * (rect.sh / rect.sw));

  useEffect(() => {
    const ctx = canvas.current?.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, PREVIEW_W, prevH);
    ctx.drawImage(image as CanvasImageSource, rect.sx, rect.sy, rect.sw, rect.sh, 0, 0, PREVIEW_W, prevH);
  }, [image, rect.sx, rect.sy, rect.sw, rect.sh, prevH]);

  const move = (dx: number, dy: number) => setView((v) => dragView(width, height, v, dx, dy, PREVIEW_W, prevH));
  const done = () => {
    const out = outputSize(rect);
    const c = document.createElement('canvas');
    c.width = out.w; c.height = out.h;
    const ctx = c.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(image as CanvasImageSource, rect.sx, rect.sy, rect.sw, rect.sh, 0, 0, out.w, out.h);
    // WebP keeps transparency at a small size; a browser that cannot write it falls back to PNG on its own.
    const webp = c.toDataURL('image/webp', 0.92);
    onDone(webp.startsWith('data:image/webp') ? webp : c.toDataURL('image/png'));
  };

  return (
    <div className="space-y-1.5 rounded-lg p-2" style={{ background: 'rgba(0,0,0,0.25)', border: '1px solid rgba(255,255,255,0.1)' }} data-testid="crop-tool" role="group" aria-label={`Crop and reposition ${label}`}>
      <p className="text-[10px] text-white/60">Drag the picture to move it, or use the arrow keys. Zoom in to keep only part of it.</p>
      <canvas ref={canvas} width={PREVIEW_W} height={prevH} data-testid="crop-preview" tabIndex={0} aria-label="Crop preview. Use the arrow keys to move."
        className="mx-auto block max-w-full cursor-grab touch-none rounded-md focus:outline-none focus-visible:ring-2 focus-visible:ring-[#d9ff00]" style={{ width: PREVIEW_W, height: prevH, background: 'repeating-conic-gradient(#222 0% 25%, #2d2d2d 0% 50%) 50% / 12px 12px' }}
        onPointerDown={(e) => { drag.current = { x: e.clientX, y: e.clientY }; (e.currentTarget as HTMLCanvasElement).setPointerCapture?.(e.pointerId); }}
        onPointerMove={(e) => { if (!drag.current) return; const dx = e.clientX - drag.current.x; const dy = e.clientY - drag.current.y; drag.current = { x: e.clientX, y: e.clientY }; move(dx, dy); }}
        onPointerUp={() => { drag.current = null; }} onPointerCancel={() => { drag.current = null; }}
        onKeyDown={(e) => { const k = { ArrowLeft: [24, 0], ArrowRight: [-24, 0], ArrowUp: [0, 24], ArrowDown: [0, -24] }[e.key]; if (k) { e.preventDefault(); move(k[0], k[1]); } }} />
      <div className="flex flex-wrap gap-1" role="group" aria-label="Shape">
        {ASPECTS.map((a) => (
          <button key={a.id} type="button" aria-pressed={aspectId === a.id} onClick={() => { setAspectId(a.id); setView((v) => ({ ...v, aspect: a.value, cx: 0.5, cy: 0.5 })); }} className="rounded-full px-2 py-0.5 text-[10px]" style={chip(aspectId === a.id)}>{a.label}</button>
        ))}
      </div>
      <label className="flex items-center gap-2 text-[10px] text-white/60">Zoom
        <input type="range" min={MIN_ZOOM} max={MAX_ZOOM} step={0.05} value={view.zoom} aria-label="Zoom" data-testid="crop-zoom" onChange={(e) => { const z = Number(e.target.value); setView((v) => ({ ...v, zoom: z })); }} className="min-w-0 flex-1" />
        <span className="w-8 text-right tabular-nums">{view.zoom.toFixed(1)}×</span>
      </label>
      <div className="flex gap-1.5">
        <button type="button" data-testid="crop-done" onClick={done} className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium" style={chip(true)}><Check size={11} />Use this crop</button>
        <button type="button" onClick={onCancel} className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] text-white/70 hover:bg-white/10"><X size={11} />Cancel</button>
      </div>
    </div>
  );
}
