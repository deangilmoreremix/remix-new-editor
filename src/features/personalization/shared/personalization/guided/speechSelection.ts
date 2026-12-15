/**
 * What the person is pointing at in the Personalization Modal's editor, published for Smart Speech: the layer they selected and where the
 * playhead is. The editor owns this state locally (selection) or in its player (playhead); Smart Speech opens from other panels, so it reads
 * the last published values when it asks where the line should land. Plain module state: no React, nothing persisted.
 */
export interface SpeechSelection {
  /** The layer the person picked by hand (not the default first layer). */
  layerId: string | null
  /** The playhead on the video's own clock, in composition frames. */
  playheadFrame: number
}

let current: SpeechSelection = { layerId: null, playheadFrame: 0 }

export function publishSpeechSelection(next: Partial<SpeechSelection>): void {
  current = { ...current, ...next }
}

export function readSpeechSelection(): SpeechSelection {
  return current
}

export function resetSpeechSelection(): void {
  current = { layerId: null, playheadFrame: 0 }
}
