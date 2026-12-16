import type { CaptionSettings } from '../shared/personalization/preview/captions'

/** The shape the shared media viewer's transcript panel reads (times in milliseconds). */
export interface ViewerTranscript {
  lang: string
  lines: { startMs: number; endMs: number; text: string }[]
}

/**
 * Turns the captions a personalized video was built with into a transcript for the viewer: search, click a line to
 * jump, copy. Returns undefined when the video has no captions (the viewer then says no transcript has been added),
 * so nothing is ever invented. The captions are used as they are: no network, no transcription.
 */
export function captionsToTranscript(captions: CaptionSettings | null | undefined): ViewerTranscript | undefined {
  if (!captions || captions.enabled === false || !Array.isArray(captions.cues)) return undefined
  const lines = captions.cues
    .filter((cue) => cue && Number.isFinite(cue.start) && Number.isFinite(cue.end) && cue.end > cue.start && typeof cue.text === 'string' && cue.text.trim())
    .map((cue) => ({
      startMs: Math.max(0, Math.round(cue.start * 1000)),
      endMs: Math.max(0, Math.round(cue.end * 1000)),
      text: cue.text.replace(/\s+/g, ' ').trim(),
    }))
    .sort((a, b) => a.startMs - b.startMs)
  return lines.length ? { lang: captions.language || 'en', lines } : undefined
}
