/**
 * Favorites that follow the account: the list of starred template ids is kept in the signed-in user's own profile
 * (Clerk unsafeMetadata, which the user can write for themselves), next to the copy in this browser. No new table is needed.
 * The newer of the two copies wins; ids only, never contact details. Signed out, or any failure, leaves this browser's list as it is.
 */
import { getFavorites, getFavoritesAt, setFavorites } from './shortlist'

export interface FavoritesCopy { ids: string[]; at: number }
type ClerkUser = { unsafeMetadata?: Record<string, unknown>; update: (p: { unsafeMetadata: Record<string, unknown> }) => Promise<unknown> }
const clerkUser = (): ClerkUser | null => { try { return ((globalThis as { Clerk?: { user?: ClerkUser | null } }).Clerk?.user) ?? null } catch { return null } }

const META_KEY = 'thumbnailFavorites'
const cleanIds = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string' && /^[\w-]{1,60}$/.test(x)).slice(0, 30) : [])

export function readRemote(user: Pick<ClerkUser, 'unsafeMetadata'> | null): FavoritesCopy | null {
  const raw = user?.unsafeMetadata?.[META_KEY] as Partial<FavoritesCopy> | undefined
  if (!raw || typeof raw !== 'object') return null
  const at = Number(raw.at)
  return { ids: cleanIds(raw.ids), at: Number.isFinite(at) ? at : 0 }
}

/** Which copy to keep: `use` is the list to show now, `push` says the account copy is older and should be replaced with it. */
export function mergeFavorites(local: FavoritesCopy, remote: FavoritesCopy | null): { use: FavoritesCopy; push: boolean } {
  if (!remote) return { use: local, push: local.ids.length > 0 }
  if (remote.at > local.at) return { use: remote, push: false }
  if (local.at > remote.at) return { use: local, push: true }
  return { use: local, push: false }
}

export async function pushFavorites(copy: FavoritesCopy): Promise<boolean> {
  const user = clerkUser()
  if (!user) return false
  try { await user.update({ unsafeMetadata: { ...(user.unsafeMetadata ?? {}), [META_KEY]: { ids: copy.ids, at: copy.at } } }); return true } catch { return false }
}

/** Brings this browser and the account into step. Returns the favorites to show (the same list when signed out). */
export async function syncFavorites(): Promise<string[]> {
  const local: FavoritesCopy = { ids: getFavorites(), at: getFavoritesAt() }
  const user = clerkUser()
  if (!user) return local.ids
  const { use, push } = mergeFavorites(local, readRemote(user))
  if (use !== local) setFavorites(use.ids, use.at)
  if (push) void pushFavorites(use)
  return use.ids
}
