import { useSyncExternalStore } from 'react'
import type { OcrLine } from './ocrIntel'

/** Text read from pictures, kept in memory only (never saved or uploaded), keyed by the picture's address. */
export interface OcrEntry { lines: OcrLine[]; size: { w: number; h: number } }
const store = new Map<string, OcrEntry>()
let version = 0
const listeners = new Set<() => void>()
const bump = () => { version++; listeners.forEach((l) => l()) }
export const setOcr = (url: string, entry: OcrEntry) => { store.set(url, entry); bump() }
export const clearOcr = () => { if (store.size) { store.clear(); bump() } }
export const getOcr = (url: string) => store.get(url)
export const ocrSnapshot = (): ReadonlyMap<string, OcrEntry> => store
const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l) } }
/** Re-renders when any picture's text changes; returns the map (read it, do not change it). */
export function useOcrStore(): ReadonlyMap<string, OcrEntry> {
  useSyncExternalStore(subscribe, () => version, () => version)
  return store
}
