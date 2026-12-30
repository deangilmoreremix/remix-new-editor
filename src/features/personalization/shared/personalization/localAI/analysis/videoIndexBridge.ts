import type { VideoContentIndex } from './videoContentIndex'

/**
 * The analysis the person is looking at in the Analyze video panel, kept where Smart Speech can read it. The panel publishes it each
 * time it changes; the Smart Speech window asks for it when it opens. Nothing is analysed here: if the person has not analysed a
 * video, there is no index and the "From the video" modes are not offered.
 */
let current: VideoContentIndex | null = null
/** The last analysis of the video that is still chosen, kept after the Analyze panel is left (step 1) so a later step can name the scene a sentence is heard in. */
let kept: VideoContentIndex | null = null
const listeners = new Set<() => void>()
export function publishVideoIndex(index: VideoContentIndex | null): void { current = index; kept = index; listeners.forEach((l) => l()) }
/** The Analyze panel is left: the analysis is no longer shown (the "From the video" modes go), but its scenes are remembered for the scene matching. */
export function retireVideoIndex(): void { current = null; listeners.forEach((l) => l()) }
export const currentVideoIndex = (): VideoContentIndex | null => current
export function onVideoIndex(l: () => void): () => void { listeners.add(l); return () => { listeners.delete(l) } }

/** The analysed video's scenes as time ranges (scene 1, scene 2, ...), for matching a spoken sentence or phrase to the scene it is heard in. Empty when nothing was analysed. */
export function currentSceneBounds(): Array<{ id: string; startSec: number; endSec: number }> {
  const index = current ?? kept
  if (!index?.scenes?.length) return []
  return index.scenes.map((s, i) => ({ id: `scene-${i + 1}`, startSec: s.startSec, endSec: s.endSec }))
}
/** "scene-3" -> "scene 3"; anything else is returned as it is. */
export const sceneLabel = (id: string | null | undefined): string => (id ? id.replace(/^scene-(\d+)$/, 'scene $1') : '')
