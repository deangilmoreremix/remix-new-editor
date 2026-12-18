'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Download, Loader2, Mail } from 'lucide-react';
import type { DesignProject } from './model';
import type { RenderAssets } from './render';
import { Hint, chip, inputStyle } from './designerUi';
import { OUTPUT_FORMATS, TIPS, EMAIL_GIF_DEFAULT, EMAIL_GIF_MAX_BYTES, browserDeps, compiledFromProject, exportGif, exportMp4, canExportMp4, applicableEffects, recordExport, isUniformScale, type AnimationKind, type GifExportResult, type Mp4Result, type OutputFormat } from './personalized';

const MIN_SIDE = 200;
const MAX_SIDE = 4096;
const mb = (n: number) => `${(n / 1048576).toFixed(2)} MB`;

export interface ExportPanelProps {
  project: DesignProject;
  assets: RenderAssets;
  /** True when the design came from a template, so a different shape can be re-laid out. */
  canRelayout: boolean;
  onResize: (f: { width: number; height: number }) => void;
  /** Real video pictures (from the Video frames tab) to use as the moving background. */
  videoFrames?: string[];
  defaultAnimation?: AnimationKind | null;
  /** Set while a picture the design needs is still loading or failed to load: a GIF would silently leave it out. */
  pictureProblem?: string | null;
  onGif?: (r: GifExportResult) => void;
  /** Set by a host that wants the GIF itself (the Video Pages animated cover): adds a "Use as animated cover" button. */
  onUseGif?: (r: GifExportResult) => void;
}

function download(blob: Blob, name: string, meta?: { kind: 'gif' | 'still'; width: number; height: number }) {
  if (meta) void recordExport({ ...meta, bytes: blob.size, label: name })
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

export default function ExportPanel({ project, assets, canRelayout, onResize, videoFrames, defaultAnimation, pictureProblem, onGif, onUseGif }: ExportPanelProps) {
  const [open, setOpen] = useState(false);
  const [cw, setCw] = useState(project.width);
  const [ch, setCh] = useState(project.height);
  const customOk = [cw, ch].every((n) => Number.isFinite(n) && n >= MIN_SIDE && n <= MAX_SIDE);
  const [seconds, setSeconds] = useState(EMAIL_GIF_DEFAULT.seconds);
  const [fps, setFps] = useState(EMAIL_GIF_DEFAULT.fps);
  const [colors, setColors] = useState(EMAIL_GIF_DEFAULT.colors);
  const [width, setWidth] = useState(EMAIL_GIF_DEFAULT.width);
  const [maxMb, setMaxMb] = useState(EMAIL_GIF_MAX_BYTES / 1048576);
  const [anim, setAnim] = useState<AnimationKind>(defaultAnimation ?? 'play-pulse');
  const effects = useMemo(() => applicableEffects(project), [project]);
  const [auto, setAuto] = useState(true);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<GifExportResult | null>(null);
  const [gifUrl, setGifUrl] = useState<string | null>(null);
  const [mp4Ok, setMp4Ok] = useState<boolean | null>(null);
  const [mp4, setMp4] = useState<Mp4Result | null>(null);
  const [mp4Url, setMp4Url] = useState<string | null>(null);
  const abort = useRef<AbortController | null>(null);

  useEffect(() => () => { abort.current?.abort(); }, []);
  // Keep the chosen movement to one this design can really show.
  useEffect(() => { if (effects.length && !effects.some((e) => e.id === anim)) setAnim(effects[0].id); }, [effects, anim]);
  // A template that moves something (for example the presenter) sets its own movement; a later manual choice stays until another template is applied.
  useEffect(() => { if (defaultAnimation) setAnim(defaultAnimation); }, [defaultAnimation]);
  useEffect(() => () => { if (gifUrl) URL.revokeObjectURL(gifUrl); }, [gifUrl]);
  useEffect(() => () => { if (mp4Url) URL.revokeObjectURL(mp4Url); }, [mp4Url]);
  useEffect(() => { let on = true; canExportMp4().then((ok) => { if (on) setMp4Ok(ok); }); return () => { on = false; }; }, []);

  const email = () => { setSeconds(3); setFps(8); setColors(256); setWidth(600); setMaxMb(2); setAuto(true); };
  const shapeOk = (f: Pick<OutputFormat, 'width' | 'height'>) => isUniformScale(f, project) || canRelayout;

  const run = async () => {
    if (pictureProblem) { setError(pictureProblem); return; } // same rule as the still export: never offer a GIF with a picture missing
    setError(null); setBusy(true); setStatus('Starting…');
    const ac = new AbortController(); abort.current = ac;
    try {
      const deps = await browserDeps();
      const compiled = compiledFromProject(project, anim);
      const r = await exportGif(compiled, assets, deps, {
        settings: { seconds, fps, colors, width }, maxBytes: Math.round(maxMb * 1048576), autoReduce: auto, backgrounds: videoFrames, signal: ac.signal, onProgress: setStatus,
      });
      if (gifUrl) URL.revokeObjectURL(gifUrl);
      setGifUrl(URL.createObjectURL(r.gif)); setResult(r); onGif?.(r);
      setStatus(null);
    } catch (e) {
      setStatus(null);
      if ((e as Error)?.name !== 'AbortError') setError(e instanceof Error && !/tainted|insecure/i.test(e.message) ? e.message : 'The GIF could not be made. A picture in the design may come from a site that blocks editing; upload it as a photo instead.');
    } finally { setBusy(false); abort.current = null; }
  };

  const runMp4 = async () => {
    if (pictureProblem) { setError(pictureProblem); return; }
    setError(null); setBusy(true); setStatus('Starting…');
    const ac = new AbortController(); abort.current = ac;
    try {
      const r = await exportMp4(compiledFromProject(project, anim), assets, { seconds, fps: Math.max(fps, 12), width, backgrounds: videoFrames, signal: ac.signal, onProgress: setStatus });
      if (mp4Url) URL.revokeObjectURL(mp4Url);
      setMp4Url(URL.createObjectURL(r.mp4)); setMp4(r); setStatus(null);
    } catch (e) {
      setStatus(null);
      if ((e as Error)?.name !== 'AbortError') setError(e instanceof Error && !/tainted|insecure/i.test(e.message) ? e.message : 'The MP4 could not be made. A picture in the design may come from a site that blocks editing; upload it instead.');
    } finally { setBusy(false); abort.current = null; }
  };

  const num = (label: string, v: number, set: (n: number) => void, min: number, max: number, step = 1) => (
    <label className="block text-[10px] text-white/50">{label}
      <input type="number" value={v} min={min} max={max} step={step} onChange={(e) => set(Math.max(min, Math.min(max, Number(e.target.value) || min)))} className="mt-0.5 w-full rounded-lg px-2 py-1 text-[11px]" style={inputStyle} />
    </label>
  );

  return (
    <div className="space-y-2 rounded-xl p-3" style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.08)' }} data-testid="export-panel">
      <div>
        <p className="mb-1 text-[10px] font-bold uppercase tracking-widest text-white/30">Size and shape<Hint tip={TIPS.size} /></p>
        <div className="flex flex-wrap gap-1" role="radiogroup" aria-label="Output size">
          {OUTPUT_FORMATS.map((f) => {
            const on = f.width === project.width && f.height === project.height;
            return <button key={f.id} type="button" role="radio" aria-checked={on} disabled={!shapeOk(f)} title={shapeOk(f) ? f.usage : 'Apply a template in Personalize first to switch to a different shape'} onClick={() => onResize(f)} className="rounded-lg px-2 py-1 text-[10px] disabled:opacity-35" style={chip(on)}>{f.label} {f.width}×{f.height}</button>;
          })}
        </div>
        <div className="mt-1.5 flex items-center gap-1.5 text-[10px] text-white/55" data-testid="custom-size">
          <span>Custom</span>
          <input type="number" min={MIN_SIDE} max={MAX_SIDE} value={cw} onChange={(e) => setCw(Number(e.target.value))} aria-label="Custom width" className="w-16 rounded-lg px-1.5 py-1" style={inputStyle} />
          <span>×</span>
          <input type="number" min={MIN_SIDE} max={MAX_SIDE} value={ch} onChange={(e) => setCh(Number(e.target.value))} aria-label="Custom height" className="w-16 rounded-lg px-1.5 py-1" style={inputStyle} />
          <button type="button" disabled={!customOk || !shapeOk({ width: cw, height: ch })} title={shapeOk({ width: cw, height: ch }) ? undefined : 'Apply a template in Personalize first to switch to a different shape'} onClick={() => onResize({ width: Math.round(cw), height: Math.round(ch) })} className="rounded-lg px-2 py-1 disabled:opacity-35" style={chip(false)}>Use</button>
          {!customOk && <span className="text-amber-300">{MIN_SIDE} to {MAX_SIDE} pixels</span>}
        </div>
      </div>
      {/* The "?" help button sits beside the toggle, not inside it: a button must not contain another button. */}
      <div className="flex items-center gap-1 rounded-lg px-2 py-1.5 text-[11px] font-medium text-white/80 hover:bg-white/5" style={{ border: '1px solid rgba(255,255,255,0.08)' }}>
        <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} className="flex flex-1 items-center justify-between text-left">
          <span className="flex items-center gap-1.5"><Mail size={12} />Animated GIF and email-ready picture</span><span className="text-white/40">{open ? 'Hide' : 'Show'}</span>
        </button>
        <Hint tip={TIPS.gif} />
      </div>
      {open && (
        <div className="space-y-2" data-testid="gif-controls">
          <p className="text-[10px] text-white/45">Made in your browser, free. The first frame is your full thumbnail, and you also get that frame as a JPEG for email apps that do not play GIFs.</p>
          <button type="button" onClick={email} className="rounded-lg px-2 py-1 text-[10px]" style={chip(false)}>Email preset: 600×338, 3 s, 8 fps, 2 MB</button>
          <div className="grid grid-cols-3 gap-2">
            {num('Seconds', seconds, setSeconds, 1, 6)}
            {num('Frames a second', fps, setFps, 4, 15)}
            {num('Width (px)', width, setWidth, 240, 1280, 10)}
            <label className="block text-[10px] text-white/50">Colours
              <select value={colors} onChange={(e) => setColors(Number(e.target.value))} className="mt-0.5 w-full rounded-lg px-2 py-1 text-[11px]" style={inputStyle}>{[256, 128, 64, 32].map((c) => <option key={c} value={c}>{c}</option>)}</select>
            </label>
            <div>{num('Max size (MB)', maxMb, setMaxMb, 0.2, 10, 0.1)}<span className="text-[10px] text-white/40">Why a limit?<Hint tip={TIPS.gifLimit} /></span></div>
            <label className="block text-[10px] text-white/50">Movement
              <select value={anim} onChange={(e) => setAnim(e.target.value as AnimationKind)} className="mt-0.5 w-full rounded-lg px-2 py-1 text-[11px]" style={inputStyle}>{effects.length === 0 && <option value={anim}>Nothing to move in this design</option>}{effects.map((a) => <option key={a.id} value={a.id}>{a.label}</option>)}</select>
            </label>
          </div>
          <label className="flex items-center gap-1.5 text-[10px] text-white/60"><input type="checkbox" checked={auto} onChange={(e) => setAuto(e.target.checked)} />Make it smaller automatically if it is over the limit</label>
          {videoFrames?.length ? <p className="text-[10px] text-emerald-300">Using {videoFrames.length} real pictures from your video as the moving background.</p> : null}
          <p className="text-[10px] text-white/40">The GIF always loops.</p>
          <div className="flex gap-2">
            <button type="button" onClick={run} disabled={busy} className="flex h-9 flex-1 items-center justify-center gap-2 rounded-xl text-xs font-semibold disabled:opacity-50 bg-primary border border-[#d9ff00]/55 text-[#d9ff00]">{busy ? <><Loader2 size={13} className="animate-spin" />Making…</> : 'Create GIF'}</button>
            {mp4Ok !== null && (
              <button type="button" onClick={runMp4} disabled={busy || !mp4Ok} data-testid="mp4-make" title={mp4Ok ? 'A real MP4 video of the animation, made in your browser. It plays once.' : 'This browser cannot make an MP4. The GIF works everywhere.'} className="rounded-xl px-3 text-xs text-white/80 hover:bg-white/10 disabled:opacity-40" style={chip(false)}>{mp4Ok ? 'Make MP4' : 'MP4 not supported here'}</button>
            )}
            {busy && <button type="button" onClick={() => abort.current?.abort()} className="rounded-xl px-3 text-xs text-white/70 hover:bg-white/10">Cancel</button>}
          </div>
          {status && <p role="status" className="text-[10px] text-white/55">{status}</p>}
          {error && <p role="alert" className="rounded-lg p-2 text-[11px] text-red-200" style={{ background: 'rgba(248,113,113,0.08)', border: '1px solid rgba(248,113,113,0.25)' }}>{error}</p>}
          {mp4 && mp4Url && (
            <div className="space-y-1.5" data-testid="mp4-result">
              <video src={mp4Url} controls loop muted playsInline className="block w-full max-w-[300px] rounded-md" aria-label="Your MP4 preview" />
              <p className="text-[10px] text-emerald-300">{mp4.plan.width}×{mp4.plan.height}, {mp4.plan.frames} frames, {mp4.plan.seconds.toFixed(1)} s, {mb(mp4.bytes)}. Plays once in most apps; use the GIF where you need a loop.</p>
              <button type="button" onClick={() => download(mp4.mp4, `thumbnail-${Date.now()}.mp4`)} className="flex items-center gap-1 rounded-lg px-2 py-1 text-[10px] text-white/80 hover:bg-white/10" style={chip(false)} data-testid="mp4-download"><Download size={11} />Download MP4</button>
            </div>
          )}
          {result && gifUrl && (
            <div className="space-y-1.5" data-testid="gif-result">
              <img src={gifUrl} alt="Your animated thumbnail" className="block w-full max-w-[300px] rounded-md" />
              <p className={`text-[10px] ${result.fits ? 'text-emerald-300' : 'text-amber-200'}`}>{result.settings.width}×{result.settings.height}, {result.frames} frames at {result.settings.fps} fps, {result.settings.colors} colours, {mb(result.bytes)}. {result.fits ? `Fits the ${mb(result.maxBytes)} limit.` : `Over the ${mb(result.maxBytes)} limit even at the smallest settings: shorten it or raise the limit.`}</p>
              {result.reduced.length > 0 && <p className="text-[10px] text-white/50">Made smaller to fit: {result.reduced.join(', ')}.</p>}
              <div className="flex flex-wrap gap-1.5">
                {onUseGif && result.fits && <button type="button" data-testid="gif-use-cover" onClick={() => onUseGif(result)} className="flex items-center gap-1 rounded-lg px-2 py-1 text-[10px] font-semibold text-white hover:bg-white/10" style={chip(true)}>Use as animated cover</button>}
                <button type="button" onClick={() => download(result.gif, `thumbnail-${Date.now()}.gif`, { kind: 'gif', width: result.settings.width, height: result.settings.height })} className="flex items-center gap-1 rounded-lg px-2 py-1 text-[10px] text-white/80 hover:bg-white/10" style={chip(false)}><Download size={11} />GIF</button>
                <button type="button" onClick={() => download(result.still, `thumbnail-still-${Date.now()}.jpg`, { kind: 'still', width: result.settings.width, height: result.settings.height })} className="flex items-center gap-1 rounded-lg px-2 py-1 text-[10px] text-white/80 hover:bg-white/10" style={chip(false)}><Download size={11} />Still JPEG (for email apps that don&rsquo;t animate)</button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
