import { useSyncExternalStore } from 'react'
import type { CompareWindow } from './personalizeSoundtrack'

/**
 * The speech the transcript editor just built, per source video, so the Preview and approve step can play original versus personalized without
 * the editor being open. Module-level (not component state) for the same reason the feature selection is; nothing here is saved or uploaded.
 */
export interface CompareEntry {
  originalUrl: string
  personalizedUrl: string
  windows: readonly CompareWindow[]
  labels: readonly string[]
}

const listeners = new Set<() => void>()
let state: Record<string, CompareEntry> = {}

const emit = () => { for (const l of [...listeners]) l() }

export const publishCompare = (sourceKey: string, entry: CompareEntry): void => { state = { ...state, [sourceKey]: entry }; emit() }

export const clearCompare = (sourceKey: string): void => {
  if (!(sourceKey in state)) return
  const { [sourceKey]: _gone, ...rest } = state
  state = rest
  emit()
}

export const getCompare = (sourceKey: string): CompareEntry | null => state[sourceKey] ?? null

export function useCompare(sourceKey: string): CompareEntry | null {
  return useSyncExternalStore(
    (fn) => { listeners.add(fn); return () => { listeners.delete(fn) } },
    () => getCompare(sourceKey),
    () => null,
  )
}
