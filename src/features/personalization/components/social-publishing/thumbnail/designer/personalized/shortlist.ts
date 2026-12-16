/**
 * The templates a person starred and the ones they used last, kept in this browser (localStorage). Ids only, never contact
 * details. Storage that is blocked or full simply means the lists are empty; nothing here can break the designer.
 */
const FAV_KEY = 'smartvideo-thumbnail-favorites-v1'
const RECENT_KEY = 'smartvideo-thumbnail-recent-v1'
export const MAX_FAVORITES = 30
export const MAX_RECENT = 6

const read = (key: string): string[] => {
  try {
    const raw = JSON.parse(globalThis.localStorage?.getItem(key) ?? '[]')
    return Array.isArray(raw) ? raw.filter((x): x is string => typeof x === 'string' && /^[\w-]{1,60}$/.test(x)).slice(0, 60) : []
  } catch { return [] }
}
const write = (key: string, ids: string[]) => { try { globalThis.localStorage?.setItem(key, JSON.stringify(ids)) } catch { /* storage unavailable */ } }

export const getFavorites = (): string[] => read(FAV_KEY)
export const getRecent = (): string[] => read(RECENT_KEY)

/** Stars or un-stars a template; returns the new list (newest star first). */
export function toggleFavorite(id: string): string[] {
  const cur = read(FAV_KEY)
  const next = cur.includes(id) ? cur.filter((x) => x !== id) : [id, ...cur].slice(0, MAX_FAVORITES)
  write(FAV_KEY, next)
  return next
}

/** Notes that a template was just used; returns the list, most recent first, without repeats. */
export function noteRecent(id: string): string[] {
  const next = [id, ...read(RECENT_KEY).filter((x) => x !== id)].slice(0, MAX_RECENT)
  write(RECENT_KEY, next)
  return next
}
