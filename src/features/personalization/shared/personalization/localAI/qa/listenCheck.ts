/**
 * "Listen and check": runs the speech recogniser (Whisper, the same model that measures word timing) over a finished audio or video
 * file and compares what it heard with the script (transcriptDiff.ts). This is the one place every quality-check surface goes through:
 * the Smart Speech window, the Personalization Modal (per voiceover and on the exported file), and the Timeline Editor (per narration
 * clip and on the rendered export).
 *
 * The model is never downloaded without the person's yes: `confirmDownload` is called with the size first, and a "no" returns null
 * (nothing is checked, nothing is reported as passed).
 */
// @ts-expect-error plain JS module: Whisper transcription behind the download consent
import { transcribeAudioUrl } from '../../../../../../lib/editor/agent/speechTiming.js'
// @ts-expect-error plain JS module: the recogniser's name and download size
import { TIMING_MODEL_MB, TIMING_MODEL_LABEL } from '../../../../../../lib/editor/agent/speechAlignmentRegistry.js'
import { heardChecks, expectedInScript, type ExpectedSpoken, type HeardInput } from './transcriptDiff'
export { expectedInScript }
import type { QaCheck } from './speechQa'

export interface ListenRequest extends Omit<HeardInput, 'heard'> {
  /** The audio (or video) file to listen to: a blob: or same-site address. */
  url: string
  /** Asks the person before a model download. Omit it when the model is known to be in this browser already. */
  confirmDownload?: (info: { sizeMB: number; model: string }) => Promise<boolean>
  signal?: AbortSignal
  /** Test hook: replaces the recogniser. */
  transcribe?: (url: string, o: { language: string; signal?: AbortSignal; confirmDownload?: unknown }) => Promise<{ text: string } | null>
}
export interface ListenResult { heard: string; checks: QaCheck[] }

export const LISTEN_MODEL_MB: number = TIMING_MODEL_MB
export const LISTEN_MODEL_LABEL: string = TIMING_MODEL_LABEL

export async function listenCheck(r: ListenRequest): Promise<ListenResult | null> {
  const run = r.transcribe ?? transcribeAudioUrl
  const res = await run(r.url, { language: (r.language ?? 'en').split('-')[0], signal: r.signal, confirmDownload: r.confirmDownload })
  if (!res) return null
  return { heard: res.text, checks: heardChecks({ script: r.script, heard: res.text, language: r.language, expected: r.expected, label: r.label, idSuffix: r.idSuffix, target: r.target }) }
}

/** The values a recipient's line must say, taken from the form/brand fields the app already holds. */
export function expectedFromFields(f: { name?: string; business?: string; offer?: string; cta?: string; website?: string; price?: string; /** The form's "Product or service" field: comma-separated names. */ productService?: string; /** Names a discovered business profile lists as services (the rest of productService are products). */ serviceNames?: readonly string[] }): ExpectedSpoken {
  const out: ExpectedSpoken = {}
  const price = f.price ?? /[$€£]\s?\d[\d,.]*|\d[\d,.]*\s?(?:dollars|euros|pounds|%|percent)/i.exec(f.offer ?? '')?.[0]
  if (f.name?.trim()) out.name = f.name.trim()
  if (f.business?.trim()) out.business = f.business.trim()
  if (price?.trim()) out.price = price.trim()
  if (f.offer?.trim() && !/\{\{/.test(f.offer)) out.offer = f.offer.trim()
  if (f.website?.trim()) out.url = f.website.trim().replace(/^https?:\/\//i, '').replace(/\/$/, '')
  if (f.cta?.trim()) out.cta = f.cta.trim()
  const services = new Set((f.serviceNames ?? []).map((n) => n.trim().toLowerCase()))
  const items = (f.productService ?? '').split(',').map((x) => x.trim()).filter((x) => x && !/\{\{/.test(x))
  // Only a name the line actually contains is listened for (expectedInScript), so naming several products asks for the one that is spoken.
  const firstSaid = (list: string[]) => list[0]
  const svc = items.filter((x) => services.has(x.toLowerCase())), prod = items.filter((x) => !services.has(x.toLowerCase()))
  if (prod.length) out.product = firstSaid(prod)
  if (svc.length) out.service = firstSaid(svc)
  return out
}

/** What to listen for in a finished file: the spoken lines of its voiceovers in time order, and the language of the first. Null when no line was spoken from Smart Speech. */
export function listenTargetFor(blob: Blob, tracks: ReadonlyArray<{ kind?: string; start: number; speech?: { script: string; language: string } }> | undefined): { url: string; script: string; language: string } | null {
  const lines = (tracks ?? []).filter((t) => t.kind === 'voiceover' && t.speech?.script?.trim()).sort((a, b) => a.start - b.start)
  if (!lines.length) return null
  return { url: URL.createObjectURL(blob), script: lines.map((t) => t.speech!.script.trim()).join(' '), language: lines[0].speech!.language }
}
