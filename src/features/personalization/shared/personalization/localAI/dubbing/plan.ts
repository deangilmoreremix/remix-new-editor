/** What a dub run will download, shown with sizes BEFORE anything starts (nothing is fetched without a yes), and small file helpers. */
import { M2M100_SIZE_MB, OPUS_SIZE_MB } from '../translation/TranslationProviderRegistry'
import { languageName, needsLargeTranslator } from './languages'
import type { DubVoice } from './voices'

/** Approximate one-time sizes of the Whisper choices (the labels in WHISPER_CHOICES quote the same numbers). */
export const WHISPER_SIZE_MB: Record<string, number> = {
  'onnx-community/whisper-tiny_timestamped': 40, 'onnx-community/whisper-base_timestamped': 80, 'onnx-community/whisper-small_timestamped': 250,
}

export interface DownloadItem { id: string; label: string; sizeMB: number; /** Already on this device: nothing to download. */ cached: boolean }

export function downloadPlan(i: { whisperModel: string; whisperCached: boolean; from: string | null; targets: ReadonlyArray<{ code: string; voice: DubVoice | null }>; translationCached?: (from: string, to: string) => boolean; voiceCached?: (v: DubVoice) => boolean }): { items: DownloadItem[]; totalMB: number } {
  const items: DownloadItem[] = [{ id: 'whisper', label: 'Speech recognition (Whisper)', sizeMB: WHISPER_SIZE_MB[i.whisperModel] ?? 80, cached: i.whisperCached }]
  const seenVoice = new Set<string>()
  for (const t of i.targets) {
    if (i.from && needsLargeTranslator(i.from, t.code)) {
      // one model answers every large-translator pair, so it is listed (and counted) once
      if (!items.some((x) => x.id === 'tr-m2m100')) items.push({ id: 'tr-m2m100', label: 'Translation into Arabic, Chinese and Japanese (M2M100, one large model)', sizeMB: M2M100_SIZE_MB, cached: i.translationCached?.(i.from, t.code) ?? false })
    } else if (i.from) items.push({ id: `tr-${i.from}-${t.code}`, label: `Translation ${languageName(i.from)} to ${languageName(t.code)} (OPUS-MT)`, sizeMB: OPUS_SIZE_MB, cached: i.translationCached?.(i.from, t.code) ?? false })
    if (t.voice) {
      const id = t.voice.engine === 'multi' ? 'voice-multi' : `voice-${t.voice.voice}`
      if (!seenVoice.has(id)) { seenVoice.add(id); items.push({ id, label: `${languageName(t.code)} voice: ${t.voice.label}`, sizeMB: t.voice.sizeMB, cached: i.voiceCached?.(t.voice) ?? false }) }
    }
  }
  return { items, totalMB: items.filter((x) => !x.cached).reduce((a, x) => a + x.sizeMB, 0) }
}

export const dubFileName = (videoName: string, language: string, ext: string): string =>
  `${(videoName || 'video').replace(/\.[a-z0-9]{2,4}$/i, '').replace(/[^\p{L}\p{N}_-]+/gu, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'video'}-dub-${language}.${ext}`

/** 16-bit PCM WAV of one or two channels. */
export function channelsToWav(channels: readonly Float32Array[], sampleRate: number): Blob {
  const ch = channels.length, len = channels[0].length, bytes = len * ch * 2
  const view = new DataView(new ArrayBuffer(44 + bytes))
  const str = (o: number, s: string) => { for (let k = 0; k < s.length; k++) view.setUint8(o + k, s.charCodeAt(k)) }
  str(0, 'RIFF'); view.setUint32(4, 36 + bytes, true); str(8, 'WAVE'); str(12, 'fmt '); view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, ch, true)
  view.setUint32(24, sampleRate, true); view.setUint32(28, sampleRate * ch * 2, true); view.setUint16(32, ch * 2, true); view.setUint16(34, 16, true); str(36, 'data'); view.setUint32(40, bytes, true)
  let o = 44
  for (let k = 0; k < len; k++) for (let c = 0; c < ch; c++) { const v = Math.max(-1, Math.min(1, channels[c][k])); view.setInt16(o, v < 0 ? v * 0x8000 : v * 0x7fff, true); o += 2 }
  return new Blob([view.buffer], { type: 'audio/wav' })
}
