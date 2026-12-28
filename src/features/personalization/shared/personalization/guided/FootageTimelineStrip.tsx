'use client'

import { useEffect, useRef, useState } from 'react'
import { C, hintStyle, secondaryButtonStyle } from './tokens'
import { decodeWaveform, moveSegmentBy, moveSegmentEdge, splitSegmentsAt } from '../preview/footageTimeline'
import type { VideoSegment } from '../preview/videoTiming'

const BUCKETS = 400
const STRIP_H = 64
const HANDLE_W = 8
const DRAG_PX = 3

type Drag = { kind: 'start' | 'end' | 'body'; index: number; x0: number; moved: boolean; origin: VideoSegment[] }

/**
 * The source clip drawn as a strip with its sound waveform (decoded in the browser) and the cut pieces laid over it. Drag a piece's
 * edges to trim it, drag its body to slide it along the clip, click to put the marker down and press "Split at marker" to cut there.
 * It edits the same `videoSegments` the number boxes edit, so everything stays in step.
 */
export function FootageTimelineStrip({ videoUrl, total, segments, onChange }: { videoUrl?: string; total: number; segments: VideoSegment[]; onChange: (next: VideoSegment[]) => void }): React.JSX.Element {
  const wrap = useRef<HTMLDivElement | null>(null)
  const canvas = useRef<HTMLCanvasElement | null>(null)
  const drag = useRef<Drag | null>(null)
  const [peaks, setPeaks] = useState<number[] | null>(null)
  const [wave, setWave] = useState<'loading' | 'ready' | 'none'>('loading')
  const [marker, setMarker] = useState<number | null>(null)
  const [width, setWidth] = useState(300)

  useEffect(() => {
    setPeaks(null)
    setWave('loading')
    if (!videoUrl) { setWave('none'); return }
    const signal = { aborted: false }
    void decodeWaveform(videoUrl, BUCKETS, signal).then((p) => {
      if (signal.aborted) return
      if (p && p.some((v) => v > 0.001)) { setPeaks(p); setWave('ready') } else setWave('none')
    })
    return () => { signal.aborted = true }
  }, [videoUrl])

  useEffect(() => {
    const el = wrap.current
    if (!el) return
    const read = () => setWidth(Math.max(120, Math.round(el.getBoundingClientRect().width)))
    read()
    if (typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(read)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  useEffect(() => {
    const c = canvas.current
    if (!c) return
    const dpr = typeof window !== 'undefined' ? Math.min(2, window.devicePixelRatio || 1) : 1
    c.width = Math.round(width * dpr)
    c.height = Math.round(STRIP_H * dpr)
    const g = c.getContext('2d')
    if (!g) return
    g.setTransform(dpr, 0, 0, dpr, 0, 0)
    g.clearRect(0, 0, width, STRIP_H)
    if (!peaks) return
    g.fillStyle = 'rgba(0,229,255,.75)'
    for (let x = 0; x < width; x++) {
      const p = peaks[Math.min(peaks.length - 1, Math.floor((x / width) * peaks.length))]
      const h = Math.max(1, p * (STRIP_H - 8))
      g.fillRect(x, (STRIP_H - h) / 2, 1, h)
    }
  }, [peaks, width])

  const px = (t: number) => (t / total) * width
  const timeAt = (clientX: number) => {
    const r = wrap.current?.getBoundingClientRect()
    if (!r) return 0
    return Math.max(0, Math.min(total, ((clientX - r.left) / Math.max(1, r.width)) * total))
  }

  const begin = (e: React.PointerEvent, kind: Drag['kind'], index: number) => {
    e.preventDefault()
    e.stopPropagation()
    ;(e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId)
    drag.current = { kind, index, x0: e.clientX, moved: false, origin: segments }
  }
  const move = (e: React.PointerEvent) => {
    const d = drag.current
    if (!d) return
    if (!d.moved && Math.abs(e.clientX - d.x0) < DRAG_PX) return
    d.moved = true
    if (d.kind === 'body') onChange(moveSegmentBy(d.origin, d.index, ((e.clientX - d.x0) / width) * total, total))
    else onChange(moveSegmentEdge(d.origin, d.index, d.kind, timeAt(e.clientX), total))
  }
  const end = (e: React.PointerEvent) => {
    const d = drag.current
    drag.current = null
    if (d && !d.moved && d.kind === 'body') setMarker(timeAt(e.clientX))
  }

  const canSplit = marker !== null && !!splitSegmentsAt(segments, marker, total)
  const fmt = (t: number) => `${(Math.round(t * 10) / 10).toFixed(1)} s`

  return (
    <div data-testid="footage-timeline" style={{ display: 'grid', gap: 4, margin: '6px 0' }}>
      <div
        ref={wrap}
        data-testid="footage-timeline-strip"
        data-wave={wave}
        onPointerDown={(e) => { setMarker(timeAt(e.clientX)) }}
        style={{ position: 'relative', height: STRIP_H, borderRadius: 6, background: 'rgba(255,255,255,.05)', border: `1px solid ${C.border}`, overflow: 'hidden', touchAction: 'none', userSelect: 'none', cursor: 'crosshair' }}
      >
        <canvas ref={canvas} data-testid="footage-timeline-wave" style={{ position: 'absolute', left: 0, top: 0, width: '100%', height: STRIP_H, pointerEvents: 'none' }} />
        {wave === 'none' && <span style={{ position: 'absolute', left: 6, top: 4, fontSize: 10, color: C.muted, pointerEvents: 'none' }}>No sound wave to show</span>}
        {segments.map((s, i) => (
          <div
            key={i}
            data-testid={`footage-timeline-piece-${i}`}
            onPointerDown={(e) => begin(e, 'body', i)}
            onPointerMove={move}
            onPointerUp={end}
            style={{ position: 'absolute', top: 0, height: '100%', left: px(s.start), width: Math.max(2, px(s.end) - px(s.start)), background: i % 2 ? 'rgba(168,85,247,.28)' : 'rgba(0,229,255,.22)', borderLeft: `2px solid ${C.cyan}`, borderRight: `2px solid ${C.cyan}`, boxSizing: 'border-box', cursor: 'grab', zIndex: 1 }}
          >
            <span style={{ position: 'absolute', left: HANDLE_W + 2, top: 2, fontSize: 10, color: C.text, pointerEvents: 'none' }}>{i + 1}</span>
            <span
              data-testid={`footage-timeline-start-${i}`}
              aria-label={`Trim the start of piece ${i + 1}`}
              onPointerDown={(e) => begin(e, 'start', i)}
              onPointerMove={move}
              onPointerUp={end}
              style={{ position: 'absolute', left: -2, top: 0, width: HANDLE_W, height: '100%', cursor: 'ew-resize', background: 'rgba(0,229,255,.55)' }}
            />
            <span
              data-testid={`footage-timeline-end-${i}`}
              aria-label={`Trim the end of piece ${i + 1}`}
              onPointerDown={(e) => begin(e, 'end', i)}
              onPointerMove={move}
              onPointerUp={end}
              style={{ position: 'absolute', right: -2, top: 0, width: HANDLE_W, height: '100%', cursor: 'ew-resize', background: 'rgba(0,229,255,.55)' }}
            />
          </div>
        ))}
        {marker !== null && <div data-testid="footage-timeline-marker" style={{ position: 'absolute', left: px(marker), top: 0, width: 2, height: '100%', background: C.danger, pointerEvents: 'none', zIndex: 2 }} />}
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <button type="button" data-testid="footage-timeline-split" disabled={!canSplit} onClick={() => { if (marker === null) return; const n = splitSegmentsAt(segments, marker, total); if (n) onChange(n) }} style={{ ...secondaryButtonStyle, minHeight: 26, fontSize: 11, padding: '0 10px' }}>Split at marker</button>
        <span data-testid="footage-timeline-readout" style={{ ...hintStyle, margin: 0 }}>{marker === null ? `Click the strip to place a marker · clip ${fmt(total)}` : `Marker at ${fmt(marker)} · clip ${fmt(total)}`}</span>
      </div>
    </div>
  )
}
