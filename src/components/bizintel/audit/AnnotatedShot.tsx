'use client'
import { useEffect, useRef, useState } from 'react'
import { annotateToCanvas, boxesFromProbe, canvasToPngBlob, BOX_STYLES } from '../../../lib/bizintel/audit/annotate.js'

export interface ShotData { width: number; height: number; image: string; probe: unknown }

/** One captured screenshot with the annotation boxes drawn client-side on a canvas, and a PNG export. */
export function AnnotatedShot({ label, shot, accent, onCanvas }: { label: string; shot: ShotData; accent: string; onCanvas?: (label: string, dataUrl: string) => void }) {
  const ref = useRef<HTMLCanvasElement>(null)
  const [error, setError] = useState('')
  const boxes = boxesFromProbe(shot.probe as never) as { kind: keyof typeof BOX_STYLES; text: string }[]
  useEffect(() => {
    const canvas = ref.current
    if (!canvas) return
    annotateToCanvas(canvas, shot.image, boxes, { cssWidth: shot.width })
      .then(() => { try { onCanvas?.(label, canvas.toDataURL('image/jpeg', 0.8)) } catch { /* optional */ } })
      .catch((e: Error) => setError(e.message))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shot])
  const save = async () => {
    if (!ref.current) return
    const blob = await canvasToPngBlob(ref.current)
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `audit-${label.toLowerCase()}-annotated.png`; a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 4000)
  }
  const counts = boxes.reduce<Record<string, number>>((m, b) => ({ ...m, [b.kind]: (m[b.kind] || 0) + 1 }), {})
  return (
    <figure style={{ margin: 0, flex: label === 'Mobile' ? '0 0 220px' : '1 1 360px', minWidth: 0 }}>
      <figcaption style={{ fontSize: 12, marginBottom: 6, display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
        <b>{label} ({shot.width}px)</b>
        {Object.entries(counts).map(([k, n]) => <span key={k} style={{ color: BOX_STYLES[k as keyof typeof BOX_STYLES].color }}>{n} {BOX_STYLES[k as keyof typeof BOX_STYLES].label.toLowerCase()}</span>)}
        <button type="button" onClick={save} style={{ marginLeft: 'auto', background: 'transparent', color: accent, border: `1px solid ${accent}`, borderRadius: 8, padding: '3px 10px', fontSize: 12, cursor: 'pointer' }}>Save annotated PNG</button>
      </figcaption>
      {error ? <p role="alert" style={{ color: '#fca5a5', fontSize: 12 }}>{error}</p> : <canvas ref={ref} aria-label={`${label} screenshot with annotation boxes`} style={{ width: '100%', height: 'auto', maxHeight: 520, objectFit: 'contain', objectPosition: 'top', border: '1px solid rgba(255,255,255,.15)', borderRadius: 6, background: '#000' }} />}
    </figure>
  )
}
