'use client'

import { useRef, useState } from 'react'
import { segmentObject } from '../localAI/engine'
import { useLocalAI } from '../localAI/useLocalAI'
import { LocalAINotice } from './LocalAINotice'
import { cutOutObject, forSegmentation, clickToImagePoint } from '../preview/objectCutout'
import { encodePixels, readPixels, PhotoFixError } from '../preview/photoFixesCanvas'
import { C, hintStyle, secondaryButtonStyle } from './tokens'

const small = { ...secondaryButtonStyle, minHeight: 26, fontSize: 10, padding: '0 8px' } as const

interface Point { fx: number; fy: number; include: boolean }

/** "logo.png" -> "logo-cutout.png"; a repeated cut-out does not stack the tag. */
export function cutoutFileName(name: string): string {
  return `${(name || 'image').replace(/\.[a-z0-9]{2,5}$/i, '').replace(/-cutout$/i, '')}-cutout.png`
}

/**
 * "Cut out an object": the person clicks the object in the picture (and, if the first try missed a part, clicks again to add it, or switches to "Leave
 * out" and clicks what should not be included). A small free model (SlimSAM) on this device outlines it, and the cut-out is ADDED as a new transparent
 * picture next to the original. The one-time model download is asked about first; nothing is uploaded and no credits are used.
 */
export function ObjectCutout({ url, name, onAdd, onNote, onClose, sessionKey }: {
  url: string
  name: string
  onAdd: (blob: Blob, fileName: string) => void
  onNote: (text: string) => void
  onClose: () => void
  /** Changes when the person moves to another business: a cut-out still running for the old one is dropped. */
  sessionKey: string
}): React.JSX.Element {
  const ai = useLocalAI('sam')
  const [points, setPoints] = useState<Point[]>([])
  const [include, setInclude] = useState(true)
  const sessionRef = useRef(sessionKey)
  sessionRef.current = sessionKey

  const click = (e: React.MouseEvent<HTMLImageElement>) => {
    const r = e.currentTarget.getBoundingClientRect()
    if (!(r.width > 0) || !(r.height > 0)) return
    const fx = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width))
    const fy = Math.min(1, Math.max(0, (e.clientY - r.top) / r.height))
    setPoints((p) => [...p.slice(-7), { fx, fy, include }]) // a handful of points is plenty; older ones drop off
  }

  const run = async () => {
    if (points.length === 0 || ai.phase === 'running') return
    const startedIn = sessionKey
    const useful = points.some((p) => p.include)
    if (!useful) { onNote('Click the object you want first (a "Leave out" click alone cannot find it).'); return }
    const result = await ai.request(async (helpers) => {
      const px = await readPixels(url)
      const { image } = forSegmentation(px)
      const pts = points.map((p) => clickToImagePoint(p.fx * image.width, p.fy * image.height, image.width, image.height, image.width, image.height))
      const mask = await segmentObject({ width: image.width, height: image.height, data: image.data }, { points: pts, labels: points.map((p) => (p.include ? 1 : 0)) }, helpers)
      const cut = cutOutObject(px, mask)
      if (!cut) return null
      return await encodePixels(cut.image, 'png')
    }).catch((e: unknown) => { if (sessionRef.current === startedIn) onNote(e instanceof PhotoFixError ? e.message : 'The cut-out could not be made.'); return undefined })
    if (sessionRef.current !== startedIn || result === undefined) return
    if (result === null) { onNote('Nothing was selected there. Click on the object itself, then press Cut out again.'); return }
    onAdd(result, cutoutFileName(name))
    onNote(`Cut out the object. Added "${cutoutFileName(name)}" next to the original, which is still there.`)
    setPoints([])
    onClose()
  }

  return (
    <div data-testid="object-cutout" style={{ flexBasis: '100%', paddingLeft: 42, display: 'grid', gap: 6 }}>
      <p style={{ ...hintStyle, margin: 0 }}>
        Click the object you want to keep. If a part was missed, click it too; to take something out, choose <strong style={{ color: C.text }}>Leave out</strong> and click it.
      </p>
      <div style={{ position: 'relative', width: 'fit-content', maxWidth: '100%', lineHeight: 0 }}>
        <img data-testid="object-cutout-image" src={url} alt={`Click the object to cut out of ${name}`} onClick={click} style={{ maxWidth: 280, maxHeight: 220, borderRadius: 8, border: `1px solid ${C.border}`, cursor: 'crosshair', display: 'block' }} />
        {points.map((p, i) => (
          <span key={i} data-testid={`object-cutout-point-${i}`} data-include={p.include ? 'yes' : 'no'} aria-hidden style={{ position: 'absolute', left: `${p.fx * 100}%`, top: `${p.fy * 100}%`, width: 12, height: 12, marginLeft: -6, marginTop: -6, borderRadius: 6, background: p.include ? '#22c55e' : '#ef4444', border: '2px solid #fff', boxShadow: '0 0 0 1px rgba(0,0,0,.5)', pointerEvents: 'none' }} />
        ))}
      </div>
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
        <button type="button" data-testid="object-cutout-include" aria-pressed={include} onClick={() => setInclude(true)} style={{ ...small, ...(include ? { boxShadow: '0 0 0 2px #22c55e' } : {}) }}>Keep</button>
        <button type="button" data-testid="object-cutout-exclude" aria-pressed={!include} onClick={() => setInclude(false)} style={{ ...small, ...(!include ? { boxShadow: '0 0 0 2px #ef4444' } : {}) }}>Leave out</button>
        <button type="button" data-testid="object-cutout-run" disabled={points.length === 0 || ai.phase === 'running'} onClick={() => void run()} style={small}>{ai.phase === 'running' ? 'Cutting out…' : 'Cut out'}</button>
        <button type="button" data-testid="object-cutout-undo" disabled={points.length === 0 || ai.phase === 'running'} onClick={() => setPoints((p) => p.slice(0, -1))} style={small}>Undo last click</button>
        <button type="button" data-testid="object-cutout-clear" disabled={points.length === 0 || ai.phase === 'running'} onClick={() => setPoints([])} style={small}>Clear</button>
        <button type="button" data-testid="object-cutout-close" onClick={() => { ai.cancel(); onClose() }} style={small}>Close</button>
      </div>
      <LocalAINotice ai={ai} doing="cuts an object out of a picture" />
    </div>
  )
}
