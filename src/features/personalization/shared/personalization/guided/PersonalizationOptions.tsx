import React, { useMemo } from 'react'
import { useDemoPersonalize } from '../DemoPersonalizeProvider'
import { PERSONALIZATION_CATEGORIES, type PersonalizationFeature } from '../registry/personalizationTypes'
import { useSelectedFeatures } from '../registry/selectionStore'
import { useCompare } from '../localAI/audio/compareStore'
import { PersonalizationTypePicker } from './PersonalizationTypePicker'
import { PersonalizationOptionPanels } from './PersonalizationOptionPanels'
import { SpeechCompare } from './SpeechCompare'
import { C, badgeStyle, hintStyle, panelStyle, secondaryButtonStyle } from './tokens'

/** These make their own file (a text list, a spreadsheet of audio, a practice video); they are not part of the video that gets approved. */
const STANDALONE = new Set(['translate', 'batch-queue', 'talking-photo', 'batch-video', 'batch-video-mp4'])

type Row = { feature: PersonalizationFeature; kind: 'audio' | 'standalone' | 'other' }

export const optionRows = (selected: readonly string[]): Row[] => {
  const rows: Row[] = []
  for (const cat of PERSONALIZATION_CATEGORIES) {
    for (const feature of cat.features) {
      if (!selected.includes(feature.id)) continue
      rows.push({ feature, kind: STANDALONE.has(feature.id) ? 'standalone' : cat.id === 'voice' || cat.id === 'language' ? 'audio' : 'other' })
    }
  }
  return rows
}

/**
 * The picker for the voice, language, talking-photo and batch options, offered in two places so a visitor meets it before the last step:
 *  - `choose` (step 3): pick what to personalize. Each option is set up in the next step.
 *  - `review` (step 4): what was chosen and whether it is part of the video that is about to be approved, said plainly.
 * Both read the same per-video selection, so ticking an option in one place shows in the other.
 */
export function PersonalizationOptions({ mode }: { mode: 'choose' | 'review' }): React.JSX.Element | null {
  const ctx = useDemoPersonalize() as { setGuidedStep?: (step: 3) => void; source?: { id?: string }; previewSettings?: { audioTracks?: ReadonlyArray<{ id: string; name?: string; kind?: string }>; videoMuted?: boolean } }
  const sourceKey = String(ctx.source?.id ?? 'default')
  const selected = useSelectedFeatures(sourceKey)
  const rows = useMemo(() => optionRows(selected), [selected])
  const compare = useCompare(sourceKey)
  const tracks = ctx.previewSettings?.audioTracks ?? []
  const hasSpeechInVideo = tracks.some((t) => t.kind === 'voiceover')

  if (mode === 'choose') {
    return (
      <div data-testid="options-choose" style={{ ...panelStyle, padding: 12, display: 'flex', flexDirection: 'column', gap: 8 }}>
        <h3 style={{ margin: 0, fontSize: 12, fontWeight: 800, textTransform: 'uppercase', letterSpacing: '.04em', color: C.text }}>Voice, language and more (optional)</h3>
        <div style={hintStyle}>Say a name out loud, translate, or make a talking-photo practice clip. Free ones run in your browser. You set each one up in the next step.</div>
        <PersonalizationTypePicker sourceKey={sourceKey} />
        <PersonalizationOptionPanels defaultOpen />
      </div>
    )
  }

  if (rows.length === 0) return null
  return (
    <div data-testid="options-review" style={{ ...panelStyle, padding: 12, display: 'flex', flexDirection: 'column', gap: 8 }}>
      <h3 style={{ margin: 0, fontSize: 12, fontWeight: 800, textTransform: 'uppercase', letterSpacing: '.04em', color: C.text }}>Your personalization options</h3>
      <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: 6 }}>
        {rows.map(({ feature, kind }) => (
          <li key={feature.id} data-testid={`options-review-${feature.id}`} style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            <span style={{ fontSize: 12, color: C.text, fontWeight: 600 }}>{feature.label}</span>
            {kind === 'audio' && (hasSpeechInVideo
              ? <span style={badgeStyle('green')}>In the video preview</span>
              : <span style={badgeStyle('muted')}>Not added to the video yet</span>)}
            {kind === 'standalone' && <span style={badgeStyle('muted')}>Separate download, not part of the approved video</span>}
            {kind === 'other' && <span style={badgeStyle('muted')}>Set up in the editor below</span>}
          </li>
        ))}
      </ul>
      {compare && (
        <div data-testid="options-review-compare" style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          <div style={{ fontSize: 11, fontWeight: 700, color: C.text }}>Hear the speech before and after</div>
          <SpeechCompare originalUrl={compare.originalUrl} personalizedUrl={compare.personalizedUrl} windows={compare.windows} labels={compare.labels} />
        </div>
      )}
      {ctx.setGuidedStep && (
        <button type="button" data-testid="options-edit" onClick={() => ctx.setGuidedStep?.(3)} style={secondaryButtonStyle}>Change these options in step 3</button>
      )}
      {(hasSpeechInVideo || rows.some((r) => r.kind === 'audio')) && (
        <div data-testid="options-review-hint" style={hintStyle}>
          {hasSpeechInVideo ? 'The spoken audio you added is part of this preview, so approving covers it. Changing it later clears the approval.' : 'Set up and add the spoken audio in step 3 to hear it in this preview before you approve.'}
        </div>
      )}
    </div>
  )
}
