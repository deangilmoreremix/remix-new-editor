import { useSyncExternalStore } from 'react'
import type { FrameCandidates, Priority } from './subjectTrack'

/** In-memory only (never saved, never uploaded): the detected frames for one video, so priority and smoothing can change without detecting again. */
export interface StoredTracking { url: string; frames: FrameCandidates[]; duration: number; src: { w: number; h: number }; label: string; priority: Priority; smoothing: number }

let current: StoredTracking | null = null
const listeners = new Set<() => void>()
export const setTracking = (t: StoredTracking | null) => { current = t; listeners.forEach((l) => l()) }
export const getTracking = () => current
const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l) } }
export const useTracking = (url: string | null): StoredTracking | null => {
  const t = useSyncExternalStore(subscribe, getTracking, getTracking)
  return t && url && t.url === url ? t : null
}

/** Changes how the stored detections are turned into a track (no new detection needed). */
export const setTrackingOptions = (patch: Partial<Pick<StoredTracking, 'priority' | 'smoothing'>>) => { if (current) setTracking({ ...current, ...patch }) }
