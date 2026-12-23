/** Connected-account discovery through the existing MuAPI route `GET /api/v1/social/ext/accounts?external_user_id=...`. */
import type { MuapiTransport } from '../transport'
import { isPublishPlatform } from './capabilities'
import type { ConnectedAccount } from './types'

const DEAD = new Set(['disconnected', 'revoked', 'expired', 'inactive', 'error', 'deauthorized'])

export function normalizeAccounts(raw: unknown): { accounts: ConnectedAccount[]; ignored: number } {
  const r = raw as { accounts?: unknown; data?: unknown } | unknown[] | null
  const list: any[] = Array.isArray(r) ? r : Array.isArray((r as any)?.accounts) ? (r as any).accounts : Array.isArray((r as any)?.data) ? (r as any).data : []
  const accounts: ConnectedAccount[] = []
  let ignored = 0
  for (const a of list) {
    const platform = String(a?.platform_name ?? a?.platform ?? '').toLowerCase()
    const id = a?.id ?? a?.account_id
    if (!isPublishPlatform(platform) || id === undefined || id === null || id === '') {
      ignored++
      continue
    }
    const usable = !(a.disconnected === true || a.is_active === false || a.active === false || DEAD.has(String(a.status ?? '').toLowerCase()))
    accounts.push({ id: String(id), platform, name: a.account_name ?? a.name ?? a.username ?? undefined, usable })
  }
  return { accounts, ignored }
}

export const accountsPath = (externalUserId: string): string => `social/ext/accounts?external_user_id=${encodeURIComponent(externalUserId)}`

export async function discoverAccounts(transport: MuapiTransport, externalUserId: string, signal?: AbortSignal): Promise<{ accounts: ConnectedAccount[]; ignored: number }> {
  if (!externalUserId) throw new TypeError('externalUserId is required to list connected accounts')
  const raw = await transport.getJson(accountsPath(externalUserId), { signal, purpose: 'social' })
  return normalizeAccounts(raw)
}
