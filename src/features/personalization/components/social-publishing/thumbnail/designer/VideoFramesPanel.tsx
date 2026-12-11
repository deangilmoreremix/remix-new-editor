'use client';

import React, { useEffect, useRef, useState } from 'react';
import { Film, Loader2 } from 'lucide-react';
import { Hint, chip } from './designerUi';
import { TIPS, extractBest, openFrameSource, type ExtractResult, type FrameSource } from './personalized';

const fmt = (t: number) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;

export interface VideoFramesPanelProps {
  /** A video already in the app (blob, data or https URL). Optional: the user can also choose a file. */
  videoUrl?: string;
  onUseBackground: (jpegDataUrl: string) => void;
  onUsePicture: (jpegDataUrl: string) => void;
  /** Real frames to animate in the GIF export. */
  onUseForGif: (jpegDataUrls: string[]) => void;
}

/** Finds the best frames of a video in this browser. It uses its own hidden video, so the page's player is not touched. */
export default function VideoFramesPanel({ videoUrl, onUseBackground, onUsePicture, onUseForGif }: VideoFramesPanelProps) {
  const [source, setSource] = useState<FrameSource | null>(null)
  const [name, setName] = useState<string>('')
  const [busy, setBusy] = useState<string | null>(null)
  const [result, setResult] = useState<ExtractResult | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [manual, setManual] = useState(0)
  const ac = useRef<AbortController | null>(null)
  const sourceRef = useRef<FrameSource | null>(null)
  sourceRef.current = source

  // Release the private video, its object URL and canvases when this panel goes away.
  // Every open and every scan gets a number; a result that arrives for an older number is dropped, and a source that finishes
  // opening after the panel is gone (or after a newer open) is released here, because nothing else owns it.
  const openGen = useRef(0)
  const scanGen = useRef(0)
  const alive = useRef(true)
  // One video element serves scans and captures, so only one of them runs at a time.
  const working = useRef(false)
  useEffect(() => { alive.current = true; return () => { alive.current = false; openGen.current += 1; scanGen.current += 1; ac.current?.abort(); sourceRef.current?.dispose() } }, [])

  const open = async (src: File | string, label: string) => {
    const id = ++openGen.current
    scanGen.current += 1; ac.current?.abort()
    setError(null); setResult(null); setBusy('Opening the video…')
    sourceRef.current?.dispose(); sourceRef.current = null; setSource(null)
    try {
      const s = await openFrameSource(src)
      if (!alive.current || id !== openGen.current) { s.dispose(); return }
      sourceRef.current = s; setSource(s); setName(label); setManual(0)
    } catch (e) { if (alive.current && id === openGen.current) setError(e instanceof Error ? e.message : 'The video could not be opened.') }
    finally { if (alive.current && id === openGen.current) setBusy(null) }
  }

  const find = async () => {
    if (!source || working.current) return
    working.current = true
    setError(null); setResult(null)
    const id = ++scanGen.current
    const c = new AbortController(); ac.current = c
    try {
      setBusy('Looking at frames…')
      const r = await extractBest(source, { signal: c.signal, onProgress: (d, t) => { if (id === scanGen.current) setBusy(`Looking at frames ${d}/${t}…`) } })
      if (id !== scanGen.current || c.signal.aborted) return
      setResult(r)
      if (!r.picks.length) setError('No frame was good enough: they were too dark, blurry or flat. Pick one by hand below.')
    } catch (e) { if ((e as Error).name !== 'AbortError' && id === scanGen.current) setError(e instanceof Error ? e.message : 'Finding frames failed.') }
    finally { working.current = false; if (alive.current && id === scanGen.current) { setBusy(null); ac.current = null } }
  }

  /** Full-size frame for the chosen moment. */
  const take = async (t: number, fn: (url: string) => void) => {
    if (!source || working.current) return
    working.current = true
    setError(null)
    try { const url = await source.capture(t); if (alive.current && sourceRef.current === source) fn(url) } catch (e) { if (alive.current) setError(e instanceof Error ? e.message : 'That frame could not be read.') }
    finally { working.current = false }
  }
  const forGif = async () => {
    if (!source || !result?.picks.length || working.current) return
    working.current = true
    setBusy('Preparing frames…')
    try {
      const urls: string[] = []
      for (const p of [...result.picks].sort((a, b) => a.time - b.time)) urls.push(await source.capture(p.time, 960))
      if (alive.current && sourceRef.current === source) onUseForGif(urls)
    } catch (e) { if (alive.current) setError(e instanceof Error ? e.message : 'The frames could not be read.') } finally { working.current = false; if (alive.current) setBusy(null) }
  }

  const btn = 'rounded-lg px-2 py-1.5 text-[11px] font-medium'
  return (
    <div className="space-y-3" data-testid="video-frames-panel">
      <p className="text-[11px] text-white/55">Pick a frame from your own video. This runs in your browser: nothing is uploaded and no credits are used.<Hint tip={TIPS.frames} /></p>
      <div className="flex flex-wrap gap-2">
        <label className={`${btn} cursor-pointer`} style={chip(false)}>
          <Film className="mr-1 inline h-3 w-3" aria-hidden />Choose a video
          <input type="file" accept="video/*" className="sr-only" aria-label="Choose a video" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void open(f, f.name) }} />
        </label>
        {videoUrl && <button type="button" className={btn} style={chip(false)} onClick={() => void open(videoUrl, 'Current video')}>Use the current video</button>}
      </div>
      {!source && !busy && !error && <p className="rounded-lg p-3 text-center text-[11px] text-white/45" style={{ border: '1px dashed rgba(255,255,255,0.15)' }}>No video yet. Choose one to find its best frames.</p>}
      {busy && <p className="flex items-center gap-2 text-[11px] text-white/70" role="status"><Loader2 className="h-3 w-3 animate-spin" aria-hidden />{busy}{ac.current && <button type="button" className="underline" onClick={() => ac.current?.abort()}>Cancel</button>}</p>}
      {error && <p className="text-[11px] text-amber-300" role="alert">{error}</p>}
      {source && (
        <div className="space-y-2">
          <p className="text-[11px] text-white/70">{name}: {fmt(source.duration)}, {source.width}×{source.height}</p>
          <button type="button" className={btn} style={chip(true)} disabled={!!busy} onClick={() => void find()}>Find the best frames</button>
        </div>
      )}
      {result && result.picks.length > 0 && (
        <div className="space-y-2">
          <p className="text-[11px] font-semibold text-white/85">Best {result.picks.length} frames</p>
          {result.note && <p className="text-[10px] text-white/50">{result.note}</p>}
          <ul className="grid grid-cols-2 gap-2">
            {result.picks.map((p) => (
              <li key={p.time} className="space-y-1 rounded-lg p-1.5" style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.08)' }}>
                <img src={result.thumbs[p.time]} alt={`Frame at ${fmt(p.time)}`} className="w-full rounded" />
                <div className="flex items-baseline justify-between text-[10px] text-white/70"><span>{fmt(p.time)}</span><span>Score {p.score}</span></div>
                <p className="text-[10px] text-white/45">{p.reasons.join(', ')}</p>
                <div className="flex gap-1">
                  <button type="button" className={btn} style={chip(false)} onClick={() => void take(p.time, onUseBackground)}>Background</button>
                  <button type="button" className={btn} style={chip(false)} onClick={() => void take(p.time, onUsePicture)}>Picture</button>
                </div>
              </li>
            ))}
          </ul>
          {result.rejected.length > 0 && <p className="text-[10px] text-white/45">Skipped {result.rejected.length}: {Object.entries(result.rejected.reduce<Record<string, number>>((m, r) => ({ ...m, [r.reason]: (m[r.reason] ?? 0) + 1 }), {})).map(([k, v]) => `${v} ${k}`).join(', ')}.</p>}
          <button type="button" className={btn} style={chip(false)} disabled={!!busy} onClick={() => void forGif()}>Use these frames in the GIF</button>
        </div>
      )}
      {source && (
        <div className="space-y-1">
          <label className="text-[11px] text-white/70" htmlFor="vf-scrub">Or choose a moment: {fmt(manual)}</label>
          <input id="vf-scrub" type="range" min={0} max={Math.max(0, Math.floor(source.duration * 10) / 10)} step={0.1} value={manual} onChange={(e) => setManual(Number(e.target.value))} className="w-full" />
          <div className="flex gap-1">
            <button type="button" className={btn} style={chip(false)} onClick={() => void take(manual, onUseBackground)}>Use as background</button>
            <button type="button" className={btn} style={chip(false)} onClick={() => void take(manual, onUsePicture)}>Add as picture</button>
          </div>
        </div>
      )}
    </div>
  )
}
