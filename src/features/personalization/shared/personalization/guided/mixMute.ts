type MixTrack = { id: string; muted: boolean }

/**
 * Mutes tracks of the audio mix and returns the function that puts them back. A track the person had already muted is left as it was (and stays muted on
 * restore); a track that is gone by the time of the restore is simply not touched. Everything is written in one update, and the tracks are read through
 * `get` so a restore never writes stale data.
 */
export function silenceTracks<T extends MixTrack>(get: () => T[] | undefined, update: ((patch: { audioTracks: T[] }) => void) | undefined, ids: readonly string[]): (() => void) | undefined {
  const tracks = get()
  if (!ids.length || !tracks || !update) return undefined
  const mine = new Set(tracks.filter((t) => ids.includes(t.id) && !t.muted).map((t) => t.id))
  if (mine.size === 0) return undefined
  update({ audioTracks: tracks.map((t) => (mine.has(t.id) ? { ...t, muted: true } : t)) })
  return () => {
    const now = get()
    if (!now || !now.some((t) => mine.has(t.id))) return
    update({ audioTracks: now.map((t) => (mine.has(t.id) ? { ...t, muted: false } : t)) })
  }
}

/** One track: see {@link silenceTracks}. */
export const silenceTrack = <T extends MixTrack>(get: () => T[] | undefined, update: ((patch: { audioTracks: T[] }) => void) | undefined, id: string | undefined) =>
  silenceTracks(get, update, id ? [id] : [])
