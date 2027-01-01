import { useCallback, useRef } from 'react'
import { useDemoPersonalize } from '../DemoPersonalizeProvider'
import { buildTrackTimingPlan, publishTrackPlan } from '../localAI/speech/trackTimingPlan'
import { retime } from '../localAI/alignment/timingAdjust'
import { voiceWindow } from '../localAI/qa/projectQa'
import type { QaCheck } from '../localAI/qa/speechQa'
import type { AssetProbe } from '../localAI/qa/projectQa'
import { DEFAULT_CAPTION_STYLE } from '../preview/captions'
import { useSpokenLine } from './useSpokenLine'
import { refreshScript } from '../localAI/speech/refreshScript'
import { useExpectedSpoken } from './useProjectQa'
// @ts-ignore -- untyped JS module
import { buildTtsTiming, transcribeAudioUrl } from '../../../../../lib/editor/agent/speechTiming.js'

/** Event the panels listen to, so a "Open ..." action expands and scrolls to the place where the thing is edited. */
export const QA_OPEN_EVENT = 'personalization-qa-open'
export function openQaTarget(target: string): boolean {
  const el = document.querySelector<HTMLElement>(`[data-qa-target="${target}"]`)
  window.dispatchEvent(new CustomEvent(QA_OPEN_EVENT, { detail: { target } }))
  const after = document.querySelector<HTMLElement>(`[data-qa-target="${target}"]`) ?? el
  after?.scrollIntoView?.({ block: 'center', behavior: 'smooth' })
  return !!after
}

/**
 * What the buttons in the quality list do. Each one changes the real project (or opens the real place to change it) and says what it
 * did. Nothing is applied that the person did not press.
 */
export function useQaActions(deps: { probes: Readonly<Record<string, AssetProbe>>; refreshTiming?: () => void; renderAgain?: () => void; setHeard?: (trackId: string, text: string) => void }) {
  const { previewSettings, updatePreviewComposition, updatePreviewLayer, removeAudioTrack, clientForm } = useDemoPersonalize()
  const formBusiness = String((clientForm as { businessName?: string } | undefined)?.businessName ?? '').trim()
  const formBusinessRef = useRef(formBusiness)
  formBusinessRef.current = formBusiness
  const { openSpeech } = useSpokenLine()
  const expectedNow = useExpectedSpoken()
  const expectedRef = useRef(expectedNow)
  expectedRef.current = expectedNow
  const live = useRef(previewSettings)
  live.current = previewSettings

  return useCallback(async (check: QaCheck): Promise<string> => {
    const a = check.action
    if (!a) return ''
    const ps = live.current
    const fps = Math.max(1, ps.fps)
    const tracks = ps.audioTracks ?? []
    const trackOf = (id?: string) => tracks.find((t) => t.id === id)
    const setTrack = (id: string, patch: Record<string, unknown>) => updatePreviewComposition({ audioTracks: tracks.map((t) => (t.id === id ? { ...t, ...patch } : t)) })
    switch (a.op) {
      case 'openAudio': return openQaTarget('audio') ? 'Opened the audio mix.' : 'The audio mix is not on this screen. Go back one step to Edit.'
      case 'openOverlay': return openQaTarget('overlay') ? 'Opened the overlay editor.' : 'The overlay editor is not on this screen. Go back one step to Edit.'
      case 'openScenes': return openQaTarget('scenes') ? 'Opened the scenes.' : 'The scenes are not on this screen.'
      case 'renderAgain': deps.renderAgain?.(); return deps.renderAgain ? 'Rendering again.' : 'Press Render to export again.'
      case 'removeTrack': { if (a.target) removeAudioTrack(a.target); return 'Removed the track.' }
      case 'hideLayers': { for (const id of (a.target ?? '').split(',').filter(Boolean)) updatePreviewLayer(id, { visible: false }); return 'Hid the layers with no picture.' }
      case 'moveToStart': { if (a.target) setTrack(a.target, { start: 0 }); return 'Moved the voiceover to the start.' }
      case 'lowerVolume': { const t = trackOf(a.target); if (t) setTrack(t.id, { volume: Math.max(0.1, Math.round(t.volume * 0.7 * 100) / 100) }); return 'Lowered the volume by 30%.' }
      case 'fitLength': { const t = trackOf(a.target); const f = t && deps.probes[t.url]?.seconds; if (t && f !== undefined) setTrack(t.id, { length: Math.max(0.1, Math.round((f - t.trimStart) * 100) / 100) }); return 'Set the length to what the file has.' }
      case 'extendVideo': {
        const t = trackOf(a.target)
        const w = t && voiceWindow(t)
        if (!t || !w) return 'The end of this voiceover is not known, so the video was not changed.'
        updatePreviewComposition({ durationInFrames: Math.max(ps.durationInFrames, Math.ceil((w.endSec + 0.2) * fps)) })
        return `Extended the video to ${(w.endSec + 0.2).toFixed(1)} s.`
      }
      case 'moveAfter': {
        const [x, y] = (a.target ?? '').split(',').map(trackOf)
        if (!x || !y) return ''
        const [first, second] = x.start <= y.start ? [x, y] : [y, x]
        const end = voiceWindow(first)?.endSec
        if (end === undefined) return 'The length of the first voiceover is not known, so nothing was moved.'
        setTrack(second.id, { start: Math.round((end + 0.1) * 100) / 100 })
        return 'The second voiceover now starts after the first. If it runs past the end, use "Extend the video".'
      }
      case 'trimCaptions': {
        const c = ps.captions
        if (!c) return ''
        const total = ps.durationInFrames / fps
        updatePreviewComposition({ captions: { ...c, cues: c.cues.filter((q) => q.start < total).map((q) => (q.end > total ? { ...q, end: total } : q)) } })
        return 'Cut the captions to the video.'
      }
      case 'retimeCaptions': {
        const t = trackOf(a.target)
        if (!t?.speech) return ''
        if (!t.speech.verified) return 'The timing of this line is estimated. Verify it first, then make the captions.'
        const tp = buildTrackTimingPlan({ info: t.speech, layers: ps.layers, brand: {}, startSec: t.start, fps, videoSec: ps.durationInFrames / fps, trackId: t.id })
        publishTrackPlan(tp, 'retimeCaptions')
        updatePreviewComposition({ captions: { enabled: true, cues: tp.captions, style: ps.captions?.style ?? DEFAULT_CAPTION_STYLE, language: t.speech.language } })
        return 'Made the captions from the spoken words.'
      }
      case 'resyncLayers': {
        const t = trackOf(a.target)
        if (!t?.speech) return ''
        const text = (k: string) => ps.layers.find((l) => l.kind === k && l.visible)?.text
        const tp = buildTrackTimingPlan({ info: t.speech, layers: ps.layers, brand: { businessName: text('businessName') || formBusinessRef.current || undefined, headline: text('headline'), offer: text('offer'), cta: text('cta') }, startSec: t.start, fps, videoSec: ps.durationInFrames / fps, trackId: t.id })
        publishTrackPlan(tp, 'resyncLayers')
        const plan = tp.visual
        plan.patches.forEach((p) => updatePreviewLayer(p.layerId, { startFrame: p.startFrame, animationDelay: p.animationDelay }))
        return `${plan.patches.length} on-screen item${plan.patches.length === 1 ? '' : 's'} now appear when spoken.`
      }
      case 'speakAgain': {
        const t = trackOf(a.target)
        // only the sentences that say a changed detail are rewritten; the rest of the line is the one that was spoken before
        const r = t?.speech ? refreshScript(t.speech.script, t.speech.values, expectedRef.current) : null
        openSpeech(r?.changes.length ? r.script : t?.speech?.script, t && r?.changes.length ? { replaceTrackId: t.id } : {})
        return r?.changes.length ? `Opened Smart Speech with ${r.changedSentences.length} sentence${r.changedSentences.length === 1 ? '' : 's'} updated (${r.changes.map((c) => `${c.from} → ${c.to}`).join(', ')}). Press Preview, then Add: the new line replaces the old voiceover.` : 'Opened Smart Speech.'
      }
      case 'listenCheck': {
        const t = trackOf(a.target)
        if (!t?.speech || !deps.setHeard) return ''
        // pressing this button is the consent: its label named the size before the click
        const res = await transcribeAudioUrl(t.url, { language: (t.speech.language || 'en').split('-')[0], confirmDownload: async () => true })
        deps.refreshTiming?.()
        if (!res) return 'Nothing was checked: the speech recogniser was not downloaded.'
        deps.setHeard(t.id, res.text)
        return res.text ? `Listened: the recogniser wrote "${res.text.slice(0, 80)}${res.text.length > 80 ? '…' : ''}". The result is in the list above.` : 'The recogniser heard no words in this audio.'
      }
      case 'verifyTiming': {
        const t = trackOf(a.target)
        if (!t?.speech) return ''
        // pressing this button is the consent: its label named the size before the click
        const timing = await buildTtsTiming({ url: t.url, script: t.speech.script, language: t.speech.language, confirmDownload: async () => true })
        deps.refreshTiming?.()
        if (!timing?.words?.length || !timing.verified) return 'The timing could not be measured (the recogniser did not load or heard nothing). The line stays estimated.'
        // approved timing, or words the person moved, belong to this same audio and are not replaced by a new measurement of it
        const decision = retime(t.speech, { source: timing.source, verified: true, confidence: timing.confidence, words: timing.words }, { audioChanged: false })
        if (decision.kept) return decision.note
        const speech = decision.info
        const next = tracks.map((x) => (x.id === t.id ? { ...x, speech } : x))
        updatePreviewComposition({ audioTracks: next })
        return `Timing measured (${timing.source}, confidence ${Number(timing.confidence).toFixed(2)}). Use "Make captions from the speech" and "Sync items to the speech" if they were not already in step.`
      }
      default: return ''
    }
  }, [deps, openSpeech, removeAudioTrack, updatePreviewComposition, updatePreviewLayer])
}
