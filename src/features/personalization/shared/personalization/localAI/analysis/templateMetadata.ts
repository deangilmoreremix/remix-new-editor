import { buildVideoContentIndex, type VideoContentIndex } from './videoContentIndex'

/**
 * Structured SmartVideo / Motion templates already know their own scenes, timings and text, so no frame is analysed for them: the
 * index is built from that metadata and says so (`sources: ['template-metadata']`).
 */
export interface TemplateLayerInfo { kind: string; text?: string; startSec: number; endSec: number }
export interface TemplateMetadata { id: string; name: string; summary?: string; durationSec: number; width?: number; height?: number; layers?: TemplateLayerInfo[] }

export function indexFromTemplate(t: TemplateMetadata): VideoContentIndex {
  const dur = Math.max(0.5, t.durationSec)
  const texts = (t.layers ?? []).filter((l) => l.text?.trim() && l.endSec > l.startSec)
  // scene boundaries are where the template's own text layers start; nothing is guessed from pixels
  const cuts = [...new Set([0, ...texts.map((l) => Math.min(dur, Math.max(0, l.startSec))), dur].map((x) => Math.round(x * 100) / 100))].sort((a, b) => a - b)
  const shots = cuts.slice(0, -1).map((c, i) => ({ index: i, startSec: c, endSec: cuts[i + 1], keyFrameSec: (c + cuts[i + 1]) / 2, confidence: 1 })).filter((s) => s.endSec - s.startSec >= 0.2).map((s, i) => ({ ...s, index: i }))
  const safe = shots.length ? shots : [{ index: 0, startSec: 0, endSec: dur, keyFrameSec: dur / 2, confidence: 1 }]
  const ocr = texts.map((l) => ({ text: l.text!.trim(), startSec: l.startSec, endSec: l.endSec, confidence: 100 }))
  const idx = buildVideoContentIndex({ sourceKey: `template:${t.id}`, durationSec: dur, width: t.width ?? 0, height: t.height ?? 0, hasAudio: false, shots: safe, ocr, silences: [{ startSec: 0, endSec: dur }] })
  idx.sources = ['template-metadata']
  if (t.summary && idx.scenes.length) idx.scenes[0] = { ...idx.scenes[0], summary: `${t.name}: ${t.summary}. ${idx.scenes[0].summary}`.replace(/\s+No text, speech or description was found\.$/, '') }
  return idx
}
