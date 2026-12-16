/**
 * What the user decided about found pictures: which ones they rejected and what role each approved picture was given.
 * Kept in this browser only (a picture address and a short role word, never the picture), so a rejected picture stays hidden
 * the next time the same website or library is searched. Reads never throw: a blocked or damaged store behaves as empty.
 */
export const REJECTED_KEY = 'smartvideo-thumb-rejected-v1'
export const ROLES_KEY = 'smartvideo-thumb-roles-v1'
export const MAX_REMEMBERED = 400

export type AssetRole = 'logo' | 'sender-logo' | 'screenshot' | 'presenter' | 'contact' | 'photo' | 'product' | 'service' | 'storefront' | 'team'

/** Every role has a real destination in the designer; nothing here is a label with no effect. */
export const ROLE_LABELS: Record<AssetRole, string> = {
  logo: 'Business logo', 'sender-logo': 'Your logo', screenshot: 'Website screenshot', presenter: 'Presenter photo', contact: 'Contact photo',
  photo: 'Business photo', product: 'Product photo', service: 'Service photo', storefront: 'Storefront photo', team: 'Team photo',
}
const ROLE_SET = new Set(Object.keys(ROLE_LABELS))

type Store = Pick<Storage, 'getItem' | 'setItem'>
const store = (s?: Store): Store | null => { try { return s ?? (typeof localStorage !== 'undefined' ? localStorage : null) } catch { return null } }

function readJson<T>(key: string, s?: Store): T | null {
  try { const raw = store(s)?.getItem(key); return raw ? (JSON.parse(raw) as T) : null } catch { return null }
}
function writeJson(key: string, value: unknown, s?: Store): boolean {
  try { const st = store(s); if (!st) return false; st.setItem(key, JSON.stringify(value)); return true } catch { return false }
}

export const getRejected = (s?: Store): string[] => {
  const v = readJson<unknown>(REJECTED_KEY, s)
  return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string').slice(-MAX_REMEMBERED) : []
}
/** Newest rejections are kept when the list is full. Returns the list after the change. */
export function rejectAsset(url: string, s?: Store): string[] {
  const next = [...getRejected(s).filter((u) => u !== url), url].slice(-MAX_REMEMBERED)
  writeJson(REJECTED_KEY, next, s)
  return next
}
export function restoreAsset(url: string, s?: Store): string[] {
  const next = getRejected(s).filter((u) => u !== url)
  writeJson(REJECTED_KEY, next, s)
  return next
}

export const getRoles = (s?: Store): Record<string, AssetRole> => {
  const v = readJson<Record<string, unknown>>(ROLES_KEY, s)
  const out: Record<string, AssetRole> = {}
  if (v && typeof v === 'object' && !Array.isArray(v)) for (const [u, r] of Object.entries(v)) if (typeof r === 'string' && ROLE_SET.has(r)) out[u] = r as AssetRole
  return out
}
/** Giving a picture a role approves it, so it can no longer be on the rejected list. */
export function setRole(url: string, role: AssetRole, s?: Store): Record<string, AssetRole> {
  const cur = getRoles(s)
  delete cur[url]
  const entries = [...Object.entries(cur), [url, role] as [string, AssetRole]].slice(-MAX_REMEMBERED)
  const next = Object.fromEntries(entries) as Record<string, AssetRole>
  writeJson(ROLES_KEY, next, s)
  if (getRejected(s).includes(url)) restoreAsset(url, s)
  return next
}
/** Rejecting a picture also forgets the role it had. */
export function rejectAndForget(url: string, s?: Store): void {
  rejectAsset(url, s)
  const cur = getRoles(s)
  if (url in cur) { delete cur[url]; writeJson(ROLES_KEY, cur, s) }
}
