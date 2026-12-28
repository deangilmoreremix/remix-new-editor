import React from 'react'
import { useDemoPersonalize } from '../DemoPersonalizeProvider'
import { getCategory } from '../registry/personalizationTypes'
import { useSelectedFeatures } from '../registry/selectionStore'
import { SpokenPersonalizationPanel } from './SpokenPersonalizationPanel'
import { TranslatePanel } from './TranslatePanel'
import { BatchSpeechPanel } from './BatchSpeechPanel'
import { TalkingPhotoPanel } from './TalkingPhotoPanel'
import { BatchTalkingPhotoPanel } from './BatchTalkingPhotoPanel'
import { BatchVideoPanel } from './BatchVideoPanel'
import { BatchOverlayVideoPanel } from './BatchOverlayVideoPanel'

/**
 * The set-up panel for every option ticked in the picker (spoken line, translation, batch speech, talking-photo
 * practice, batch videos). One mapping used by step 3 and by the editor, so the same panel never exists twice on screen.
 */
export function PersonalizationOptionPanels({ defaultOpen = false }: { defaultOpen?: boolean } = {}): React.JSX.Element | null {
  const ctx = useDemoPersonalize() as { source?: { id?: string } }
  const selected = useSelectedFeatures(String(ctx.source?.id ?? 'default'))
  const voice = [...(getCategory('voice')?.features ?? []), ...(getCategory('language')?.features ?? [])].some((f) => selected.includes(f.id))
  const any = voice || ['translate', 'batch-queue', 'talking-photo', 'batch-video', 'batch-video-mp4', 'batch-overlay-video'].some((id) => selected.includes(id))
  if (!any) return null
  return (
    <div data-testid="option-panels" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      {voice && <SpokenPersonalizationPanel defaultOpen={defaultOpen} />}
      {selected.includes('translate') && <TranslatePanel defaultOpen={defaultOpen} />}
      {selected.includes('batch-queue') && <BatchSpeechPanel defaultOpen={defaultOpen} />}
      {selected.includes('talking-photo') && <TalkingPhotoPanel defaultOpen={defaultOpen} />}
      {selected.includes('batch-overlay-video') && <BatchOverlayVideoPanel defaultOpen={defaultOpen} />}
      {selected.includes('batch-video') && <BatchTalkingPhotoPanel defaultOpen={defaultOpen} />}
      {selected.includes('batch-video-mp4') && <BatchVideoPanel defaultOpen={defaultOpen} />}
    </div>
  )
}
