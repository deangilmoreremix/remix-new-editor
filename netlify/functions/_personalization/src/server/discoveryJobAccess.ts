import { getDiscoveryJobById, getDiscoveryJobForUser, type DiscoveryJobRow } from './discoveryJobs'

// Anonymous jobs are owned by `anon-<client ip>` (or plain `anon`). The IP a
// server sees is not stable across one visitor's requests (mobile networks,
// VPNs, IPv4/IPv6 switching, proxy pools), so an IP match cannot be required to
// read a job: the create call and the next status call would 404 at random.
// An anonymous job is therefore readable by whoever holds its job id, an
// unguessable UUID, and it only holds results scraped from a public website.
// A signed-in user's job is never readable this way: it needs the owner id.
const isAnonymousOwner = (ownerId: string) => ownerId === 'anon' || ownerId.startsWith('anon-')

export async function loadJobForCaller(jobId: string, jobOwnerId: string): Promise<DiscoveryJobRow | null> {
  const owned = await getDiscoveryJobForUser(jobId, jobOwnerId)
  if (owned) return owned
  const byId = await getDiscoveryJobById(jobId)
  return byId && isAnonymousOwner(byId.clerk_user_id) ? byId : null
}
