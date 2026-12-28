/**
 * Server side of "Save to my clients" (VP-012). Video Pages writes a saved client into this browser (savedProfileStore.ts); the
 * Personalization Modal already mirrors saved clients to the account (businessProfilesApi.ts -> /api/personalization/business-profiles,
 * owner-only). These two functions let Video Pages use the same mirror, so a profile follows the owner to another device:
 *
 *   pushSavedClient(clientId)   after a local save: send that one client. Best effort; false when the server is not reachable / not set up.
 *   pullSavedClients(ownerId)   before reading saved profiles: one merge pass (last write wins, never sends another account's businesses),
 *                               then every profile that arrived FROM THE SERVER for this signed-in account is stamped with the owner id.
 *
 * Why the stamp: the server keeps the account's own businesses but not the browser-side owner marker (`ownerId`), and Video Pages only offers
 * a snapshot without that marker as "saved on this device". A snapshot that the server returned for the signed-in account IS that account's,
 * so it is marked as such here, with its own time (`updatedAt`) left alone. A profile that only exists on this device keeps no marker until
 * the owner presses "Claim for my account". Nothing here throws into the UI.
 */
import { importClients, loadClients } from '../../features/personalization/shared/personalization/clientProfile'
import { pushClient, rebaseAfterSync, syncBusinessProfilesScoped } from '../../features/personalization/shared/personalization/businessProfilesApi'

export type PullState = 'synced' | 'offline'

/**
 * Ids of profiles that were made on THIS device with no recorded owner and then uploaded by the sync pass. They are on the account now, but
 * they stay "saved on this device" (claimable) until the owner presses "Claim for my account": being uploaded is not a claim. Without this
 * list the next pass would see them on the server and mistake them for profiles that came from another device.
 */
const DEVICE_ONLY_KEY = 'smartvideo_vp_device_only'
const readDeviceOnly = (): Set<string> => {
  try { const raw = JSON.parse(localStorage.getItem(DEVICE_ONLY_KEY) ?? '[]'); return new Set(Array.isArray(raw) ? raw.filter((x): x is string => typeof x === 'string').slice(0, 500) : []) } catch { return new Set() }
}
const writeDeviceOnly = (ids: Set<string>): void => { try { localStorage.setItem(DEVICE_ONLY_KEY, JSON.stringify([...ids].slice(-500))) } catch { /* storage full: best effort */ } }

/** Send one saved client to the account. */
export async function pushSavedClient(clientId: string): Promise<boolean> {
  try {
    const c = loadClients().find((x) => x.id === clientId)
    return c ? await pushClient(c) : false
  } catch { return false }
}

/** One merge pass with the account's saved businesses. `changed` is true when this device's list is different afterwards. */
export async function pullSavedClients(ownerId: string | null | undefined): Promise<{ state: PullState; changed: boolean }> {
  const owner = typeof ownerId === 'string' ? ownerId.trim() : ''
  if (!owner) return { state: 'offline', changed: false }
  try {
    const before = JSON.stringify(loadClients())
    const deviceOnly = readDeviceOnly()
    const out = await syncBusinessProfilesScoped(loadClients)
    if (!out) return { state: 'offline', changed: false }
    importClients(rebaseAfterSync(out.snapshot, loadClients(), out.merged))
    // Only when the server confirmed whose businesses these are (an older server sends no account tag: then nothing is stamped).
    if (out.scope !== 'unverified') {
      // Made here with no owner and not on the server before this pass: it stays device-local (claimable) from now on, even once uploaded.
      for (const c of out.snapshot) if (c.savedProfile && !c.savedProfile.ownerId && !out.serverIds.has(c.id)) deviceOnly.add(c.id)
      writeDeviceOnly(deviceOnly)
      const now = loadClients()
      const stamped = now.map((c) => (out.serverIds.has(c.id) && !deviceOnly.has(c.id) && c.savedProfile && !c.savedProfile.ownerId ? { ...c, savedProfile: { ...c.savedProfile, ownerId: owner } } : c))
      if (stamped.some((c, i) => c !== now[i])) importClients(stamped)
    }
    return { state: 'synced', changed: JSON.stringify(loadClients()) !== before }
  } catch { return { state: 'offline', changed: false } }
}

/** After a Video Pages save or a claim: keep the account copy in step. Resolves true when the account now has it. */
export async function mirrorToAccount(clientId: string): Promise<boolean> {
  return pushSavedClient(clientId)
}

