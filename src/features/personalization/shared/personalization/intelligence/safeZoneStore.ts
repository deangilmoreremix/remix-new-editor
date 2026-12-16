import { useSyncExternalStore } from 'react'
import { PLATFORM_ZONES, type PlatformZone } from './safeZones'

/**
 * Which platform's safe zone is drawn on the preview, and any margins the customer adjusted. Guides only: they never change the
 * video. Kept in this browser (localStorage, when it works) so a customer's adjustments are still there next time.
 */
export interface ZoneMargins { top: number; bottom: number; left: number; right: number }
interface State { platformId: string | null; overrides: Record<string, ZoneMargins> }

const KEY = 'smartvideo.safeZones.v1'
const clamp = (v: unknown, d: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(0.45, Math.max(0, v)) : d)

function load(): State {
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(KEY) : null
    if (!raw) return { platformId: null, overrides: {} }
    const p = JSON.parse(raw) as Partial<State>
    const overrides: Record<string, ZoneMargins> = {}
    for (const z of PLATFORM_ZONES) { const o = p.overrides?.[z.id]; if (o) overrides[z.id] = { top: clamp(o.top, z.top), bottom: clamp(o.bottom, z.bottom), left: clamp(o.left, z.left), right: clamp(o.right, z.right) } }
    return { platformId: PLATFORM_ZONES.some((z) => z.id === p.platformId) ? (p.platformId as string) : null, overrides }
  } catch { return { platformId: null, overrides: {} } }
}

let state: State = load()
const listeners = new Set<() => void>()
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(state)) } catch { /* storage unavailable: the guides still work for this visit */ } }
const emit = () => { save(); listeners.forEach((l) => l()) }
const snap = () => state
const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l) } }

export const selectPlatform = (id: string | null) => { state = { ...state, platformId: id }; emit() }
export const setMargins = (id: string, m: Partial<ZoneMargins>) => {
  const base = PLATFORM_ZONES.find((z) => z.id === id)
  if (!base) return
  const cur = state.overrides[id] ?? { top: base.top, bottom: base.bottom, left: base.left, right: base.right }
  state = { ...state, overrides: { ...state.overrides, [id]: { top: clamp(m.top ?? cur.top, cur.top), bottom: clamp(m.bottom ?? cur.bottom, cur.bottom), left: clamp(m.left ?? cur.left, cur.left), right: clamp(m.right ?? cur.right, cur.right) } } }
  emit()
}
export const resetMargins = (id: string) => { const { [id]: _drop, ...rest } = state.overrides; state = { ...state, overrides: rest }; emit() }
/** For tests. */
export const __resetSafeZones = () => { state = { platformId: null, overrides: {} }; listeners.forEach((l) => l()) }

/** A zone with the customer's adjusted margins, if any. `adjusted` says so, because an adjusted zone is no longer the platform's estimate. */
export const effectiveZone = (z: PlatformZone, s: State = state): PlatformZone & { adjusted: boolean } => {
  const o = s.overrides[z.id]
  return o ? { ...z, ...o, adjusted: true } : { ...z, adjusted: false }
}
export const useSafeZoneState = (): State => useSyncExternalStore(subscribe, snap, snap)
