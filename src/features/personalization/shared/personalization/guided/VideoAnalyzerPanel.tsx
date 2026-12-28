'use client'

import { useMemo } from 'react'
import { useDemoPersonalize } from '../DemoPersonalizeProvider'
import { buildPreviewInput } from './buildPreviewInput'
import { useSpokenLine } from './useSpokenLine'
import type { TemplateMetadata } from '../localAI/analysis/templateMetadata'
import type { VerifiedFacts } from '../localAI/analysis/sceneScript'
import { VideoAnalyzerView } from './VideoAnalyzerView'

/** In the guided modal: reads the chosen video and the profile, and sends scene lines to Smart Speech. */
export function VideoAnalyzerPanel(): React.JSX.Element | null {
  const ctx = useDemoPersonalize()
  const { clientForm = {}, previewVideo, previewSettings, motionTemplate } = ctx
  const { openSpeech, status } = useSpokenLine()
  let url: string | null = null
  try { const input = buildPreviewInput(ctx); url = input?.videoUrl && !input.isImageSource ? input.videoUrl : null } catch { url = null }
  const facts = useMemo<VerifiedFacts>(() => ({
    businessName: (clientForm.businessName || clientForm.name) as string | undefined, location: clientForm.location as string | undefined,
    phone: clientForm.phone as string | undefined, website: clientForm.website as string | undefined, cta: clientForm.callToAction as string | undefined,
  }), [clientForm.businessName, clientForm.name, clientForm.location, clientForm.phone, clientForm.website, clientForm.callToAction])
  const fps = previewSettings?.fps > 0 ? previewSettings.fps : 30
  const layers = previewSettings?.layers
  const template = useMemo<TemplateMetadata | null>(() => previewVideo?.kind === 'motion-template' && motionTemplate ? {
    id: motionTemplate.id, name: motionTemplate.nameEn || motionTemplate.name, summary: motionTemplate.summaryEn || motionTemplate.summary, durationSec: motionTemplate.durationSec,
    layers: (layers ?? []).filter((l) => l.visible && l.text).map((l) => ({ kind: l.kind, text: l.text, startSec: l.startFrame / fps, endSec: (l.endFrame ?? motionTemplate.durationInFrames) / fps })),
  } : null, [previewVideo?.kind, motionTemplate, layers, fps])
  return <VideoAnalyzerView url={url} name={previewVideo?.title} facts={facts} template={template} speak={(t) => openSpeech(t)} speakStatus={status} />
}
