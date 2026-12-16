import { useSyncExternalStore } from 'react'

/**
 * Which personalization features the user ticked, per source video. A tiny module-level store (not component state), so Simple and Advanced
 * mode - and any remount - always see the same selection. Persisted in localStorage; reading or writing it can fail (private mode,
 * blocked storage) and then the selection simply lives for the session. Nothing here changes the saved project schema.
 */
const KEY = 'personalization.selectedFeatures.v1'

type Shape = Record<string, string[]>
const listeners = new Set<() => void>()
const EMPTY: readonly string[] = Object.freeze([])

function read(): Shape {
  try {
    const raw = JSON.parse(globalThis.localStorage?.getItem(KEY) ?? '{}')
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {}
    const out: Shape = {}
    for (const [k, v] of Object.entries(raw)) if (Array.isArray(v)) out[k] = v.filter((x): x is string => typeof x === 'string')
    return out
  } catch { return {} }
}

let state: Shape = read()

function write(next: Shape) {
  state = next
  try { globalThis.localStorage?.setItem(KEY, JSON.stringify(next)) } catch { /* kept in memory for this session */ }
  for (const l of [...listeners]) l()
}

export const getSelectedFeatures = (sourceKey: string): readonly string[] => state[sourceKey] ?? EMPTY

export function toggleFeature(sourceKey: string, featureId: string): void {
  const cur = state[sourceKey] ?? []
  write({ ...state, [sourceKey]: cur.includes(featureId) ? cur.filter((x) => x !== featureId) : [...cur, featureId] })
}

export function clearSelectedFeatures(sourceKey: string): void {
  const { [sourceKey]: _removed, ...rest } = state
  write(rest)
}

/** Test helper: re-read storage. */
export function __resetSelectionStore(): void { state = read(); for (const l of [...listeners]) l() }

export function useSelectedFeatures(sourceKey: string): readonly string[] {
  return useSyncExternalStore(
    (fn) => { listeners.add(fn); return () => { listeners.delete(fn) } },
    () => getSelectedFeatures(sourceKey),
    () => EMPTY,
  )
}
