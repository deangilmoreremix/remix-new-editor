/**
 * The real browser implementations behind `DubDeps`: WebAudio decoding, the Whisper worker, the token-safe translator and the free local voices.
 * Nothing here calls a paid service: translation runs with the browser's own translator or an OPUS-MT pair model; the 480 MB M2M100 model is used only for the
 * pairs the small ones cannot do well (English to Arabic, Chinese and Japanese), with names protected, and it is switched off for every other pair. Speech uses Piper or the multilingual Supertonic model. Downloads go through the callbacks.
 */
import type { DecodedChannels, DubDeps } from './pipeline'
import { transcribeVideo } from '../engine'
import { needsLargeTranslator } from './languages'
import { properNouns } from './terms'
// @ts-ignore -- untyped JS module
import { translateLine } from '../../../../../../lib/editor/agent/speechTranslate.js'
// @ts-ignore -- untyped JS module
import { generatePiperSpeech } from '../../../../../../lib/editor/agent/piperSpeech.js'
// @ts-ignore -- untyped JS module
import { generateMultilingualSpeech } from '../../../../../../lib/editor/agent/multilingualSpeech.js'

/** Longest video the browser decodes whole (a stereo float copy of the audio is held in memory). */
export const MAX_DUB_SECONDS = 10 * 60

type AudioCtor = typeof AudioContext
const audioCtor = (): AudioCtor => {
  const g = globalThis as { AudioContext?: AudioCtor; webkitAudioContext?: AudioCtor }
  const C = g.AudioContext ?? g.webkitAudioContext
  if (!C) throw new Error('This browser cannot decode audio.')
  return C
}

export async function decodeBlobAudio(blob: Blob, maxSeconds = MAX_DUB_SECONDS): Promise<DecodedChannels> {
  const ctx = new (audioCtor())()
  try {
    let buf: AudioBuffer
    try { buf = await ctx.decodeAudioData(await blob.arrayBuffer()) } catch { throw new Error('This video has no audio track this browser can decode, so there is nothing to dub.') }
    if (buf.duration > maxSeconds) throw new Error(`This video is ${(buf.duration / 60).toFixed(1)} minutes long; the in-browser dub supports up to ${Math.round(maxSeconds / 60)} minutes.`)
    const n = Math.min(2, buf.numberOfChannels)
    return { channels: Array.from({ length: n }, (_, c) => Float32Array.from(buf.getChannelData(c))), sampleRate: buf.sampleRate }
  } finally { void ctx.close().catch(() => undefined) }
}

async function clipSamples(url: string): Promise<{ samples: Float32Array; sampleRate: number }> {
  try {
    const d = await decodeBlobAudio(await (await fetch(url)).blob(), 120)
    const mono = d.channels.length === 1 ? d.channels[0] : d.channels[0].map((v, i) => (v + d.channels[1][i]) / 2)
    return { samples: mono, sampleRate: d.sampleRate }
  } finally { URL.revokeObjectURL(url) }
}

export function makeBrowserDeps(source: Blob): DubDeps {
  return {
    decode: async () => decodeBlobAudio(source),
    transcribe: async (audio, o) => {
      const out = await transcribeVideo('', { audio, model: o.model, language: o.language, signal: o.signal, onProgress: (p) => o.onProgress?.(p.progress ?? 0) } as Parameters<typeof transcribeVideo>[1])
      return { text: out.text, captions: out.captions }
    },
    translate: async (text, from, to, o) => {
      // the large pair: only M2M100, with every name in the line protected (the same token protection and unchanged quality check Smart Speech uses)
      const large = needsLargeTranslator(from, to)
      const r = await translateLine({ text, from, to, signal: o.signal, confirmDownload: o.confirmDownload, ...(large ? { terms: properNouns(text), disabled: ['browser', 'opus-mt'] } : { disabled: ['m2m100'] }) })
      return { text: r.text as string, engine: r.engine as string, warnings: r.warnings as string[] | undefined }
    },
    speak: async ({ text, voice, speed }, o) => {
      const url: string = voice.engine === 'piper'
        ? await generatePiperSpeech({ text, voice: voice.voice, speed }, { signal: o.signal, confirmDownload: o.confirmDownload })
        : await generateMultilingualSpeech({ text, voice: voice.voice, language: voice.language, speed }, { signal: o.signal, confirmDownload: o.confirmDownload })
      return clipSamples(url)
    },
  }
}
