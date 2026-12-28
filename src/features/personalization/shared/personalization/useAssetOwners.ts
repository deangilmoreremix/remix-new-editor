import { useRef } from 'react'
import { savedAssetUrls } from './thumbnailHandoff'

/**
 * Remembers which saved client was selected when each picture first appeared in the job. The job keeps its pictures when another client
 * is picked, so this is what tells a logo added for client A apart from one added for client B, and a project resumed for a client from
 * the pictures it brought back (they are new to the job, so they belong to the client that was resumed).
 *
 * Returns the addresses owned by the selected client, or null when no saved client is selected (nothing to tell apart).
 */
export function useAssetOwners(assets: Partial<Record<string, unknown>> | null | undefined, clientId: string | null | undefined): ReadonlySet<string> | null {
  const owners = useRef(new Map<string, string>())
  const cid = clientId || ''
  for (const u of savedAssetUrls(assets)) if (!owners.current.has(u)) owners.current.set(u, cid)
  if (!cid) return null
  const mine = new Set<string>()
  for (const [u, o] of owners.current) if (o === cid) mine.add(u)
  return mine
}
