/**
 * Free local voices for a dub, chosen by the TARGET language. Two engines speak other languages in this app:
 *  - Piper: one small voice per download (about 21 to 137 MB), 34 languages, the voice itself fixes the language;
 *  - Supertonic (multilingual): one 398 MB model, 31 languages, 10 preset voices.
 * The list comes from the same voice data Smart Speech uses, so a language offered here is one Smart Speech can really speak. No paid voice is ever listed and nothing
 * here clones or imitates the original speaker: every voice is a stock voice.
 */
// @ts-ignore -- untyped JS module
import { PIPER_VOICE_ROWS, piperVoiceMB } from '../../../../../../lib/editor/agent/piperVoices.js'
// @ts-ignore -- untyped JS module
import { MULTI_VOICES, MULTI_LANGUAGES, MULTI_MODEL_MB } from '../../../../../../lib/editor/agent/localVoices.js'

export type DubEngine = 'piper' | 'multi'
export interface DubVoice { engine: DubEngine; voice: string; label: string; sizeMB: number; language: string }

const QUALITY_RANK: Record<string, number> = { medium: 0, high: 1, low: 2, x_low: 3 }

/** Voices that can speak `language`, the default first: a medium-quality Piper voice (smallest good download), then the multilingual presets. */
export function dubVoicesFor(language: string): DubVoice[] {
  const piper: DubVoice[] = (PIPER_VOICE_ROWS as Array<[string, string, string, string, string, number, number]>)
    .filter((r) => r[1] === language)
    .sort((a, b) => (QUALITY_RANK[a[4]] ?? 9) - (QUALITY_RANK[b[4]] ?? 9) || a[5] - b[5])
    .map((r) => ({ engine: 'piper' as const, voice: r[0], label: `Piper ${r[3]} (${r[2].replace('_', '-')}, ${r[4].replace('_', ' ')} quality)`, sizeMB: piperVoiceMB(r[0]) as number, language }))
  const multi: DubVoice[] = (MULTI_LANGUAGES as string[][]).some(([c]) => c === language)
    ? (MULTI_VOICES as string[][]).map(([v, label]) => ({ engine: 'multi' as const, voice: v, label: `Multilingual ${label}`, sizeMB: MULTI_MODEL_MB as number, language }))
    : []
  return [...piper, ...multi]
}

export const defaultDubVoice = (language: string): DubVoice | null => dubVoicesFor(language)[0] ?? null
