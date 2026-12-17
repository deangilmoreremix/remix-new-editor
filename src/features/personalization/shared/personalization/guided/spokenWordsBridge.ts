/**
 * "Personalize words" in the Smart Speech window hands over to the Spoken personalization panel's transcript editor (which already
 * rebuilds the original soundtrack with a changed name or phrase). It is offered only while that panel is on screen, so the button
 * can never lead nowhere.
 */
let mounted = 0
export function registerWordEditor(): () => void { mounted += 1; return () => { mounted -= 1 } }
export const personalizeWordsAvailable = (): boolean => mounted > 0
export function requestWordEditor(): void { if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('spoken-words-editor')) }

/**
 * "Translate and dub" and "Personalized in several languages" in the Smart Speech window hand over to the Dub panel and the Batch panel the same way.
 * A mode is offered only while its panel is mounted, so the button can never lead nowhere.
 */
export type SpokenPanelKind = 'dub' | 'batch'
const panels: Record<SpokenPanelKind, number> = { dub: 0, batch: 0 }
export function registerSpokenPanel(kind: SpokenPanelKind): () => void { panels[kind] += 1; return () => { panels[kind] -= 1 } }
export const spokenPanelAvailable = (kind: SpokenPanelKind): boolean => panels[kind] > 0
export function openSpokenPanel(kind: SpokenPanelKind): void { if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('spoken-open-panel', { detail: kind })) }
