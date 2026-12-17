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

/**
 * The item (or items) a video is about, as every panel should read it: what the customer featured in the plan, else what the form says. The form's
 * product/service field is often an auto-filled list of everything the site sells, so a featured item must win over it; with nothing featured the
 * form's value (typed or filled) is used as before. Products come first, in the order they were chosen.
 */
export function featuredItemNames(selection: PlanSelectionState, formValue?: string | null): string | undefined {
  const names = [...selection.products, ...selection.services].map((n) => n.trim()).filter(Boolean)
  return names.length ? names.join(', ') : (formValue ?? '').trim() || undefined
}

/** The first featured item only, for a panel that works on one item at a time (one clip, one price). */
export function firstFeaturedItem(selection: PlanSelectionState, formValue?: string | null): string | undefined {
  const names = [...selection.products, ...selection.services].map((n) => n.trim()).filter(Boolean)
  return names[0] ?? ((formValue ?? '').trim() || undefined)
}

/** The same form with its product/service replaced by what is featured. Returns the very same object when nothing is featured. */
export function withFeaturedItem<T extends { productService?: string | null }>(client: T, selection: PlanSelectionState): T {
  const names = featuredItemNames(selection, null)
  return names && names !== client.productService ? { ...client, productService: names } : client
}

