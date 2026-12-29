/**
 * layers harness: mounts the REAL OverlayEditor inside the REAL DemoPersonalizeProvider (so undo/redo, lock and every edit are the
 * product's own code) in a real Chromium page. A Playwright script clicks, drags and resizes with the mouse. This file only seeds
 * settings (shapes, Lottie, layers) through the provider's own update functions and exposes the settings for the script to read.
 */
import React, { useEffect } from 'react'
import { createRoot } from 'react-dom/client'
import { DemoPersonalizeProvider, useDemoPersonalize } from '../../../src/features/personalization/shared/personalization/DemoPersonalizeProvider'
import { OverlayEditor } from '../../../src/features/personalization/shared/personalization/guided/OverlayEditor'
import { defaultShape } from '../../../src/features/personalization/shared/personalization/preview/shapes'
import { defaultLottieClip } from '../../../src/features/personalization/shared/personalization/preview/lottie'
import { evaluateLayoutQuality, buildPlacementInput, collidingLayerIds } from '../../../src/features/personalization/shared/personalization/preview/placement'
import { useLayoutQuality } from '../../../src/features/personalization/shared/personalization/guided/useLayoutQuality'
import { LayoutQualityPanel } from '../../../src/features/personalization/shared/personalization/guided/LayoutQualityPanel'
import type { PreviewInputProps } from '../../../src/features/personalization/shared/personalization/preview/types'

const w = window as unknown as Record<string, unknown>
const svg = (wd: number, h: number, inner: string) => `data:image/svg+xml;utf8,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${wd}" height="${h}">${inner}</svg>`)}`
const POSTER = svg(1920, 1080, '<rect width="1920" height="1080" fill="#1e3a8a"/><rect x="0" y="540" width="1920" height="540" fill="#0f766e"/>')
const BRAND: PreviewInputProps['brand'] = { businessName: 'Acme Roofing', headline: 'Fast roofing', offer: '', cta: 'Call now', phone: '', website: '', logoUrl: null, productUrl: null, serviceUrl: null }
const ANIM = { v: '5.7.0', fr: 30, ip: 0, op: 60, w: 200, h: 200, nm: 'spin', layers: [{ ty: 4, ind: 1, nm: 'sq', ip: 0, op: 60, st: 0, sr: 1, ks: { o: { a: 0, k: 100 }, r: { a: 1, k: [{ t: 0, s: [0], e: [360], i: { x: [0.5], y: [1] }, o: { x: [0.5], y: [0] } }, { t: 60, s: [360] }] }, p: { a: 0, k: [100, 100, 0] }, a: { a: 0, k: [0, 0, 0] }, s: { a: 0, k: [100, 100, 100] } }, shapes: [{ ty: 'gr', it: [{ ty: 'rc', d: 1, s: { a: 0, k: [100, 100] }, p: { a: 0, k: [0, 0] }, r: { a: 0, k: 0 } }, { ty: 'fl', c: { a: 0, k: [1, 0.3, 0.2, 1] }, o: { a: 0, k: 100 } }, { ty: 'tr', p: { a: 0, k: [0, 0] }, a: { a: 0, k: [0, 0] }, s: { a: 0, k: [100, 100] }, r: { a: 0, k: 0 }, o: { a: 0, k: 100 } }] }] }] }

function Probe({ live }: { live: boolean }): React.JSX.Element {
  const ctx = useDemoPersonalize()
  w.__ctx = ctx
  useEffect(() => {
    // Shapes, a Lottie clip and a long headline for the collision case. Written through the product's own setter.
    ctx.updatePreviewComposition({
      aspectRatio: '16:9',
      durationInFrames: 150,
      shapes: [
        defaultShape('rect', 'shape-rect-1', { x: 0.3, y: 0.7, width: 0.2, height: 0.1, fill: '#f59e0b', startFrame: 0, animation: 'none' }),
        defaultShape('star', 'shape-star-1', { x: 0.75, y: 0.3, width: 0.12, height: 0.12, fill: '#fde047', startFrame: 0, animation: 'none' }),
      ],
      lotties: [defaultLottieClip('lottie-1', 'Spinning square', ANIM as never, { x: 0.8, y: 0.75, width: 0.12 })],
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  const settings = ctx.previewSettings
  w.__settings = settings
  w.__quality = () => evaluateLayoutQuality(buildPlacementInput({ settings: ctx.previewSettings, brand: BRAND }))
  w.__colliding = () => [...collidingLayerIds(buildPlacementInput({ settings: ctx.previewSettings, brand: BRAND }))]
  const input: PreviewInputProps = { videoUrl: null, posterUrl: POSTER, isImageSource: true, audioUrl: null, settings, brand: BRAND }
  const quality = useLayoutQuality(input)
  const showQuality = new URLSearchParams(location.search).get('quality') === '1'
  return <><OverlayEditor inputProps={input} liveStage={live} showOptionPanels showReviewPanels={false} advancedTypography />{showQuality ? <div style={{ marginTop: 12 }}><LayoutQualityPanel quality={quality} layers={settings.layers} /></div> : null}</>
}

const live = new URLSearchParams(location.search).get('live') === '1'
createRoot(document.getElementById('root')!).render(<DemoPersonalizeProvider testMode><Probe live={live} /></DemoPersonalizeProvider>)
setTimeout(() => { w.__ready = true }, 1500)
