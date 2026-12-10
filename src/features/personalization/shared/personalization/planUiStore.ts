/**
 * The few choices the Business Overview and "Prepare this video" share: which products and services the video is
 * about. A tiny in-memory store (no persistence, no network) so both panels agree without prop-drilling through the
 * modal. It holds names only, never facts.
 */
import { useSyncExternalStore } from 'react'
import type { ToneId } from './brandTone'

export interface PlanSelectionState { products: string[]; services: string[] }

let state: PlanSelectionState = { products: [], services: [] }
const listeners = new Set<() => void>()
const emit = () => listeners.forEach((l) => l())

export const getPlanSelection = (): PlanSelectionState => state
export function setPlanSelection(next: PlanSelectionState): void {
  if (next.products.join('\u0000') === state.products.join('\u0000') && next.services.join('\u0000') === state.services.join('\u0000')) return
  state = { products: [...next.products], services: [...next.services] }
  emit()
}
export const resetPlanSelection = (): void => { setPlanSelection({ products: [], services: [] }); setPlanTone(null) }

/** The tone a person chose for the suggested wording (null = none chosen). Shared so the spoken-line panel writes in the same tone. */
let tone: ToneId | null = null
export const getPlanTone = (): ToneId | null => tone
export function setPlanTone(next: ToneId | null): void {
  if (next === tone) return
  tone = next
  emit()
}
export function usePlanTone(): [ToneId | null, (next: ToneId | null) => void] {
  const snap = useSyncExternalStore((cb) => { listeners.add(cb); return () => { listeners.delete(cb) } }, getPlanTone, getPlanTone)
  return [snap, setPlanTone]
}

export function usePlanSelection(): [PlanSelectionState, (next: PlanSelectionState) => void] {
  const snap = useSyncExternalStore((cb) => { listeners.add(cb); return () => { listeners.delete(cb) } }, getPlanSelection, getPlanSelection)
  return [snap, setPlanSelection]
}
