import { useSyncExternalStore } from 'react'
import type { AssetReport } from './imageIntel'

/** The last "Optimize assets" report, in memory only, so the one-click fixes can act on it. */
let current: AssetReport | null = null
const listeners = new Set<() => void>()
export const setAssetReport = (r: AssetReport | null) => { current = r; listeners.forEach((l) => l()) }
export const getAssetReport = () => current
const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l) } }
export const useAssetReport = (): AssetReport | null => useSyncExternalStore(subscribe, getAssetReport, getAssetReport)
