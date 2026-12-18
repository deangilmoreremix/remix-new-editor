/** A collapsed section that loads the visual asset tools only when opened (keeps Konva, Remotion and MediaInfo out of the page bundle). */
import React, { Suspense, useEffect, useState } from 'react'
import type { GifDeps } from '../../../lib/bizintel/video/gifExport'
import type { VisualAssetToolsProps } from './VisualAssetTools'

const Tools = React.lazy(() => import('./VisualAssetTools').then((m) => ({ default: m.VisualAssetTools })))

export default function VisualAssetToolsDisclosure(props: VisualAssetToolsProps & { title?: string }) {
  const [open, setOpen] = useState(false)
  const [gifDeps, setGifDeps] = useState<GifDeps | undefined>(props.gifDeps)
  useEffect(() => {
    if (!open || gifDeps) return
    import('../../../lib/bizintel/video/gifDeps').then((m) => setGifDeps(m.gifDeps)).catch(() => { /* GIF export stays hidden */ })
  }, [open, gifDeps])
  return (
    <details data-testid="visual-asset-tools" onToggle={(e) => setOpen((e.currentTarget as HTMLDetailsElement).open)} style={{ border: '1px solid rgba(255,255,255,0.08)', borderRadius: 12, padding: 12, background: 'rgba(255,255,255,0.03)' }}>
      <summary style={{ cursor: 'pointer', color: props.accent ?? '#22d3ee' }}>{props.title ?? 'Brand colours, image check, graphics and business videos'}</summary>
      {open && <div style={{ marginTop: 12 }}><Suspense fallback={<div style={{ color: '#9ca3af' }}>Loading...</div>}><Tools {...props} gifDeps={gifDeps} /></Suspense></div>}
    </details>
  )
}
