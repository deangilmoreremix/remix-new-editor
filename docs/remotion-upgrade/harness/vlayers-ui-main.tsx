/**
 * vlayers UI harness: the REAL OverlayEditor (with FootageTimingPanel and VideoLayersPanel) inside the REAL DemoPersonalizeProvider, on a
 * real source video. A Playwright script clicks the panels and drags the stage; settings are read back from the provider.
 */
import React from 'react'
import { createRoot } from 'react-dom/client'
import { DemoPersonalizeProvider, useDemoPersonalize } from '../../../src/features/personalization/shared/personalization/DemoPersonalizeProvider'
import { OverlayEditor } from '../../../src/features/personalization/shared/personalization/guided/OverlayEditor'
import type { PreviewInputProps } from '../../../src/features/personalization/shared/personalization/preview/types'

const w = window as unknown as Record<string, unknown>
const BRAND: PreviewInputProps['brand'] = { businessName: '', headline: '', offer: '', cta: '', phone: '', website: '', logoUrl: null, productUrl: null, serviceUrl: null }
function Probe(): React.JSX.Element {
  const ctx = useDemoPersonalize()
  w.__ctx = ctx
  w.__settings = ctx.previewSettings
  const input: PreviewInputProps = { videoUrl: '/fixtures/vl-count.mp4', posterUrl: null, isImageSource: false, audioUrl: null, settings: ctx.previewSettings, brand: BRAND }
  return <OverlayEditor inputProps={input} liveStage={false} showOptionPanels showReviewPanels={false} advancedTypography />
}
createRoot(document.getElementById('root')!).render(<DemoPersonalizeProvider testMode><Probe /></DemoPersonalizeProvider>)
setTimeout(() => { w.__ready = true }, 1500)
