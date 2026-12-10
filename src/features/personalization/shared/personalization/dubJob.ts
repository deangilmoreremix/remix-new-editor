/**
 * Dub the chosen video into another language, inside the modal: the existing premium translate model (MuAPI `heygen-video-translate`, the same one the
 * video tools use) translates the speech, clones the voice and matches the lips. The result comes back into the preview with an undo.
 *
 * Pure helpers plus an orchestrator with injected provider calls, so the rules are tested without a network. Nothing here starts on its own: the panel calls
 * `runDub` only after the person has read the cost note, ticked the confirmation and pressed Start. The free local translation of overlays and captions
 * stays in the Translate panel; the local voices speak English only, so spoken dubbing is a provider job.
 */

export const DUB_MODEL_ID = 'heygen-video-translate'

export type DubDeps = {
  processV2V: (apiKey: string, params: Record<string, unknown>) => Promise<{ url?: string } | null | undefined>
  /** Optional. When the provider can price the job first, the note shows the figure; otherwise it says the provider sets the price. */
  estimateV2VCost?: (params: Record<string, unknown>, signal?: AbortSignal) => Promise<{ cost: number; currency: string }>
}

export type DubReadinessInput = { videoUrl?: string | null; hasKey: boolean; language: string; languages: readonly string[]; videoSec?: number | null }

/** The provider limits input videos to 120 seconds. */
export const DUB_MAX_SECONDS = 120

export function dubReadiness(i: DubReadinessInput): { ok: true } | { ok: false; reason: string } {
  if (!i.videoUrl) return { ok: false, reason: 'Choose a video in the Your video step first.' }
  if (!/^https:\/\//i.test(i.videoUrl)) return { ok: false, reason: 'This video only exists in your browser. Upload it to the Asset Library first, because the provider has to be able to fetch it.' }
  if (!i.languages.includes(i.language)) return { ok: false, reason: 'Choose a language from the list.' }
  if (i.videoSec != null && i.videoSec > DUB_MAX_SECONDS) return { ok: false, reason: `The provider takes videos up to ${DUB_MAX_SECONDS} seconds. This one is ${Math.round(i.videoSec)} seconds.` }
  if (!i.hasKey) return { ok: false, reason: 'Add your MuAPI key in Settings first. Dubbing runs on that account.' }
  return { ok: true }
}

/** What the person is told before anything starts. A figure is shown only when the provider priced it; none is invented. */
export function dubDisclosure(language: string, estimate: { cost: number; currency: string } | null): string {
  return [
    estimate
      ? `This uses credits on your MuAPI account. The provider estimates ${estimate.cost} ${estimate.currency} for ${language}; the final charge is set by the provider when the job is accepted.`
      : 'This uses credits on your MuAPI account; the provider sets the price and it is charged when the job is accepted.',
    `The voice in the video is translated into ${language}, cloned and lip-synced automatically. Check the result for names, numbers and pronunciation before you use it.`,
    'The video is fetched by the provider from its public address.',
    'Stop waiting only stops waiting here. A job the provider already accepted may still finish and be charged.',
    'Nothing starts until you press Start.',
  ].join(' ')
}

export class DubCancelled extends Error {
  constructor() { super('Dubbing stopped waiting.'); this.name = 'DubCancelled' }
}

export type RunDubInput = { apiKey: string; videoUrl: string; language: string; languages: readonly string[]; signal?: AbortSignal }

/** Submits the video and waits for the dubbed one. Cancelling rejects with `DubCancelled` at once; it cannot recall a job the provider already accepted. */
export async function runDub(deps: DubDeps, input: RunDubInput): Promise<{ url: string }> {
  const { apiKey, videoUrl, language, languages, signal } = input
  if (!/^https:\/\//i.test(videoUrl)) throw new Error('The video must be at a public https address.')
  if (!languages.includes(language)) throw new Error('Choose a language from the list.')
  if (signal?.aborted) throw new DubCancelled()
  const job = deps.processV2V(apiKey, { model: DUB_MODEL_ID, video_url: videoUrl, options: { language } })
  const res = signal
    ? await new Promise<Awaited<typeof job>>((resolve, reject) => {
        const stop = () => reject(new DubCancelled())
        signal.addEventListener('abort', stop, { once: true })
        job.then((v) => { signal.removeEventListener('abort', stop); resolve(v) }, (e) => { signal.removeEventListener('abort', stop); reject(e) })
      })
    : await job
  const url = res?.url
  if (!url || !/^https:\/\//i.test(url)) throw new Error('The provider did not return a video.')
  return { url }
}

/** Asks the provider to price the job. Returns null when it cannot (never throws), so the note falls back to "the provider sets the price". */
export async function estimateDub(deps: DubDeps, videoUrl: string, language: string, signal?: AbortSignal): Promise<{ cost: number; currency: string } | null> {
  if (!deps.estimateV2VCost || !/^https:\/\//i.test(videoUrl)) return null
  try { return await deps.estimateV2VCost({ model: DUB_MODEL_ID, video_url: videoUrl, options: { language } }, signal) } catch { return null }
}
