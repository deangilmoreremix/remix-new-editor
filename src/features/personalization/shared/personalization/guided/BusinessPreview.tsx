'use client'

import { useMemo } from 'react'
import { useDemoPersonalize } from '../DemoPersonalizeProvider'
import { businessPreviewInput } from '../businessPreview'
import type { BusinessPlanSummary } from '../bulkPlans'
import type { BusinessPrep } from '../bulkPrep'
import type { PreviewLayoutId } from '../preview/types'
import { TemplateLivePreview } from './PersonalizationTemplateBrowser'
import { C } from './tokens'

/**
 * The approved source video with ONE business's own logo, photos, headline and CTA drawn on it, in the same
 * free in-browser composition the preview step uses. It is a preview of the plan, not a finished video: nothing
 * is rendered on a server and no credits are used. A business with no photo for a slot shows that slot empty.
 */
export function BusinessPreview({ name, plan, prep }: { name: string; plan: BusinessPlanSummary | null; prep: BusinessPrep }): React.JSX.Element {
  const { previewSettings, source, previewVideo } = useDemoPersonalize()
  const input = useMemo(
    () => (previewSettings ? businessPreviewInput({ source, previewSettings, previewVideo }, plan, prep, name) : null),
    [previewSettings, source, previewVideo, plan, prep, name],
  )
  if (!input) return <div style={{ fontSize: 10, color: C.muted2 }}>Choose a source video to see this business on it.</div>
  const item = { kind: 'layout' as const, id: `bulk-${name}` as PreviewLayoutId, name, description: 'Business plan preview', category: 'layouts' as const }
  return (
    <div data-testid="business-preview" style={{ width: 240, margin: '4px 0' }}>
      <TemplateLivePreview item={item} inputProps={input} playing={false} />
      <div style={{ fontSize: 9, color: C.muted2, marginTop: 2 }}>Plan preview for {name}. Not a finished video; no credits used.</div>
    </div>
  )
}
