/**
 * What the user decided about found pictures: which ones they rejected and what role each approved picture was given.
 * Kept in this browser only (a picture address and a short role word, never the picture), so a rejected picture stays hidden
 * the next time the same website or library is searched. Reads never throw: a blocked or damaged store behaves as empty.
 */
export const REJECTED_KEY = 'smartvideo-thumb-rejected-v1'
export const ROLES_KEY = 'smartvideo-thumb-roles-v1'
/** The businesses whose choices are remembered, newest last, so the store cannot grow without bound. */
export const SCOPES_KEY = 'smartvideo-thumb-scopes-v1'
export const MAX_REMEMBERED = 400
export const MAX_SCOPES = 60

export type AssetRole = 'logo' | 'sender-logo' | 'screenshot' | 'presenter' | 'contact' | 'photo' | 'product' | 'service' | 'storefront' | 'team' | 'background'

/** Every role has a real destination in the designer; nothing here is a label with no effect. */
export const ROLE_LABELS: Record<AssetRole, string> = {
  logo: 'Business logo', 'sender-logo': 'Your logo', screenshot: 'Website screenshot', presenter: 'Presenter photo', contact: 'Contact photo',
  photo: 'Business photo', product: 'Product photo', service: 'Service photo', storefront: 'Storefront photo', team: 'Team photo', background: 'Background photo',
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

/**
 * The same choices, kept separately for each business (see assetScope.ts). A picture hidden for Nair Dental is not hidden for
 * Smile Co., and a role given to one business's picture is never shown on another's. Scope '' is the older shared list.
 */
export function prefsFor(scope: string, s?: Store) {
  const rk = scope ? `${REJECTED_KEY}:${scope}` : REJECTED_KEY
  const lk = scope ? `${ROLES_KEY}:${scope}` : ROLES_KEY
  const touch = () => {
    if (!scope) return
    const known = (readJson<unknown>(SCOPES_KEY, s) as unknown[] | null)?.filter((x): x is string => typeof x === 'string') ?? []
    const next = [...known.filter((x) => x !== scope), scope]
    while (next.length > MAX_SCOPES) {
      const old = next.shift() as string
      try { const st = store(s); st?.setItem(`${REJECTED_KEY}:${old}`, '[]'); st?.setItem(`${ROLES_KEY}:${old}`, '{}') } catch { /* blocked storage */ }
    }
    writeJson(SCOPES_KEY, next, s)
  }
  const getRej = (): string[] => {
    const v = readJson<unknown>(rk, s)
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string').slice(-MAX_REMEMBERED) : []
  }
  const getRol = (): Record<string, AssetRole> => {
    const v = readJson<Record<string, unknown>>(lk, s)
    const out: Record<string, AssetRole> = {}
    if (v && typeof v === 'object' && !Array.isArray(v)) for (const [u, r] of Object.entries(v)) if (typeof r === 'string' && ROLE_SET.has(r)) out[u] = r as AssetRole
    return out
  }
  return {
    scope,
    getRejected: getRej,
    getRoles: getRol,
    reject(url: string): string[] {
      const roles = getRol()
      if (url in roles) { delete roles[url]; writeJson(lk, roles, s) }
      const next = [...getRej().filter((u) => u !== url), url].slice(-MAX_REMEMBERED)
      writeJson(rk, next, s); touch()
      return next
    },
    restore(url: string): string[] {
      const next = getRej().filter((u) => u !== url)
      writeJson(rk, next, s)
      return next
    },
    /** Giving a picture a role approves it, so it can no longer be on the rejected list. */
    approve(url: string, role: AssetRole): Record<string, AssetRole> {
      const cur = getRol(); delete cur[url]
      const next = Object.fromEntries([...Object.entries(cur), [url, role] as [string, AssetRole]].slice(-MAX_REMEMBERED)) as Record<string, AssetRole>
      writeJson(lk, next, s); touch()
      if (getRej().includes(url)) writeJson(rk, getRej().filter((u) => u !== url), s)
      return next
    },
    /** Takes the approval back without hiding the picture. */
    unapprove(url: string): Record<string, AssetRole> {
      const cur = getRol(); delete cur[url]; writeJson(lk, cur, s); return cur
    },
  }
}
