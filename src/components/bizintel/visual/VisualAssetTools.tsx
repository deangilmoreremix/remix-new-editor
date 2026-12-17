/**
 * Visual asset tools in one panel: brand colours from images, image optimiser, marketing graphics, business videos and a
 * video technical report. Mounted inside the existing thumbnail designer / Personalizer / Video Outreach screens, not a studio.
 */
import React, { useState } from 'react'
import { NEUTRAL_BRAND, type BrandSlots } from '../../../lib/bizintel/visual/brandSlots'
import type { GifDeps } from '../../../lib/bizintel/video/gifExport'
import { BizVideoPanel } from './BizVideoPanel'
import { BrandPalettePanel } from './BrandPalettePanel'
import { GraphicTemplatesPanel } from './GraphicTemplatesPanel'
import { ImageOptimizerPanel } from './ImageOptimizerPanel'
import { VideoReportPanel } from './VideoReportPanel'
import { OutlineButton } from './ui'

const TABS = [['brand', 'Brand colours'], ['images', 'Image check'], ['graphics', 'Graphics'], ['video', 'Videos'], ['report', 'Video report']] as const

export interface VisualAssetToolsProps {
  /** Accent colour for buttons: lime in the main app, cyan in the Next.js app. */
  accent?: string
  businessName?: string
  logoUrl?: string
  fonts?: string[]
  /** Brand kit slots when the customer already has a kit; colours extracted here override them. */
  brand?: BrandSlots
  onBrandColors?: (colorFields: { primary_colors: string; secondary_colors: string }) => void
  loadKonva?: () => Promise<any>
  gifDeps?: GifDeps
  /** `() => import('mediainfo.js')`; the video report tab is disabled without it. */
  loadMediaInfo?: () => Promise<any>
  mediaInfoLocateFile?: (path: string, prefix: string) => string
}

export function VisualAssetTools({ accent = '#22d3ee', businessName, logoUrl, fonts, brand, onBrandColors, loadKonva, gifDeps, loadMediaInfo, mediaInfoLocateFile }: VisualAssetToolsProps) {
  const [tab, setTab] = useState<(typeof TABS)[number][0]>('brand')
  const [slots, setSlots] = useState<BrandSlots>(brand ?? { ...NEUTRAL_BRAND, name: businessName ?? '', logoUrl })
  return (
    <div style={{ display: 'grid', gap: 12 }}>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        {TABS.map(([k, label]) => <OutlineButton key={k} accent={accent} onClick={() => setTab(k)} style={{ background: tab === k ? 'rgba(255,255,255,0.08)' : 'transparent' }}>{label}</OutlineButton>)}
      </div>
      {tab === 'brand' && <BrandPalettePanel accent={accent} businessName={businessName} fonts={fonts} onBrand={(b, f) => { setSlots({ ...b, logoUrl: logoUrl ?? b.logoUrl }); onBrandColors?.(f) }} />}
      {tab === 'images' && <ImageOptimizerPanel accent={accent} />}
      {tab === 'graphics' && <GraphicTemplatesPanel accent={accent} brand={slots} loadKonva={loadKonva} />}
      {tab === 'video' && <BizVideoPanel accent={accent} brand={slots} gifDeps={gifDeps} />}
      {tab === 'report' && <VideoReportPanel load={loadMediaInfo} locateFile={mediaInfoLocateFile} />}
    </div>
  )
}
