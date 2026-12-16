import { clearStudioPosition, coveredStudio, type Rect, type StudioClearance } from '../captions/studioClearance'
import { layerBlockers } from '../captions/captionBlockers'
import type { StudioCaptions } from '../captions/studioCaptions'
import { studioMeasurer } from '../captions/studioMeasure'
import type { PersonalizationPreviewSettings, PreviewInputProps } from '../preview/types'

/** What the Studio captions would cover on this frame: the captions and the layers that are on screen while a caption is. */
export interface CaptionAvoid { studio: StudioCaptions; width: number; height: number; blockers: Rect[]; /** Where the followed subject is while captions show, when it has been tracked. */ subject?: Rect | null }

/** Null unless the video has enabled captions made in the Caption Studio (the only captions there are). */
export function captionAvoid(
  settings: Pick<PersonalizationPreviewSettings, 'layers' | 'width' | 'height' | 'fps' | 'captions'> & { brandFonts?: PersonalizationPreviewSettings['brandFonts'] },
  brand: PreviewInputProps['brand'] | undefined,
  subject?: Rect | null,
): CaptionAvoid | null {
  const c = settings.captions
  const studio = c?.studio
  if (!c || !c.enabled || !studio || studio.pages.length === 0) return null
  const width = settings.width || 1920, height = settings.height || 1080, fps = settings.fps > 0 ? settings.fps : 30
  const windows = studio.pages.map((p) => ({ startFrame: Math.floor((p.startMs / 1000) * fps), endFrame: Math.ceil(((p.startMs + p.durationMs) / 1000) * fps) }))
  const blockers = brand && settings.layers ? layerBlockers(settings.layers, brand, width, height, windows, settings.brandFonts) : []
  return { studio, width, height, blockers, subject: subject ?? null }
}

/** The captions' height moved clear of the layers, or as it is when it already is clear (or cannot be). */
export const clearOf = (a: CaptionAvoid): StudioClearance => clearStudioPosition(a.studio, a.subject ? [...a.blockers, a.subject] : a.blockers, a.width, a.height, studioMeasurer(a.studio.style, a.height) ?? undefined)
/** True when the captions, where they are now, sit on the followed subject. */
export const coversSubject = (a: CaptionAvoid): boolean => (a.subject ? coveredStudio(a.studio, [a.subject], a.width, a.height, studioMeasurer(a.studio.style, a.height) ?? undefined).length > 0 : false)
export const coveredNow = (a: CaptionAvoid): number => coveredStudio(a.studio, a.blockers, a.width, a.height, studioMeasurer(a.studio.style, a.height) ?? undefined).length
