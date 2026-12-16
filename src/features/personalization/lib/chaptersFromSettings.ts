/**
 * Chapters for a finished personalized video, taken from what the video really contains: its opening scene, the video
 * itself, the branded end card and a closing scene. Nothing is invented. They are only honest when the result IS the
 * rendered composition (the layers were added in this browser); a plain AI clip has none of these parts, so it gets none.
 */
import { sceneLengths } from '../shared/personalization/preview/presets'
import { endCardFrames } from '../shared/personalization/preview/endCard'

type SettingsLike = {
  fps?: number
  durationInFrames?: number
  layers?: Array<{ kind?: string; visible?: boolean }>
} | null | undefined

export type ResultChapter = { startMs: number; title: string }

export function chaptersFromSettings(settings: SettingsLike, { rendered }: { rendered: boolean }): ResultChapter[] {
  if (!rendered || !settings) return []
  const fps = typeof settings.fps === 'number' && settings.fps > 0 ? settings.fps : 0
  if (!fps) return []
  const video = Math.max(1, Math.round(settings.durationInFrames || 1))
  const { intro, outro } = sceneLengths(settings as Parameters<typeof sceneLengths>[0])
  const ms = (frames: number) => Math.round((frames / fps) * 1000)
  const list: ResultChapter[] = []
  if (intro > 0) list.push({ startMs: 0, title: 'Intro' })
  list.push({ startMs: ms(intro), title: 'Video' })
  const hasEndCard = (settings.layers ?? []).some((l) => l && l.kind === 'endCard' && l.visible)
  if (hasEndCard) {
    const card = endCardFrames(video)
    // An end card that would start right where the video does adds nothing.
    if (card.start > 0) list.push({ startMs: ms(intro + card.start), title: 'End card' })
  }
  if (outro > 0) list.push({ startMs: ms(intro + video), title: 'Closing scene' })
  return list.length > 1 ? list.sort((a, b) => a.startMs - b.startMs) : []
}
