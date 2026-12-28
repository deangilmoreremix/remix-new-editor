import type { VideoContentIndex } from './videoContentIndex'

/**
 * The analysis the person is looking at in the Analyze video panel, kept where Smart Speech can read it. The panel publishes it each
 * time it changes; the Smart Speech window asks for it when it opens. Nothing is analysed here: if the person has not analysed a
 * video, there is no index and the "From the video" modes are not offered.
 */
let current: VideoContentIndex | null = null
const listeners = new Set<() => void>()
export function publishVideoIndex(index: VideoContentIndex | null): void { current = index; listeners.forEach((l) => l()) }
export const currentVideoIndex = (): VideoContentIndex | null => current
export function onVideoIndex(l: () => void): () => void { listeners.add(l); return () => { listeners.delete(l) } }
