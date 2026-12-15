/**
 * "Personalize words" in the Smart Speech window hands over to the Spoken personalization panel's transcript editor (which already
 * rebuilds the original soundtrack with a changed name or phrase). It is offered only while that panel is on screen, so the button
 * can never lead nowhere.
 */
let mounted = 0
export function registerWordEditor(): () => void { mounted += 1; return () => { mounted -= 1 } }
export const personalizeWordsAvailable = (): boolean => mounted > 0
export function requestWordEditor(): void { if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('spoken-words-editor')) }
