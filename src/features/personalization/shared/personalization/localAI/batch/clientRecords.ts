import type { BatchRecord } from './BatchPersonalizationQueue'
import { profileFromClient, validateTemplates, type ClientLike } from '../../registry/variableRegistry'
import { discoveredVariables } from '../../profileSuggestions'
import { restoreProfile } from '../../savedProfile'

type SavedClient = ClientLike & { id?: string | number; name?: string; website?: string; savedProfile?: unknown }

/**
 * One record per saved business for the existing batch queues. Each record carries that business's own saved facts (what the person typed plus what
 * its website published: product, service, offer, location, call to action), so a line like "{{offer}}" is filled from the right business only.
 */
export function batchRecordsFromClients(clients: ReadonlyArray<SavedClient | null | undefined>, now: Date = new Date()): BatchRecord[] {
  const out: BatchRecord[] = []
  for (const c of clients) {
    if (!c?.id) continue
    const saved = restoreProfile(c.savedProfile as never, c.website)
    out.push({
      id: String(c.id),
      profile: profileFromClient(c, discoveredVariables(saved, c, now)),
      label: String(c.businessName || c.name || c.id),
    })
  }
  return out
}

export interface BatchLine { id: string; label: string; text: string; ready: number; total: number }

const LINES: ReadonlyArray<{ id: string; label: string; text: string }> = [
  { id: 'intro', label: 'Introduction', text: 'Hi {{first_name}}, I made this video for {{business_name}}.' },
  { id: 'product', label: 'Product', text: 'This one is about {{product_name}} from {{business_name}}.' },
  { id: 'service', label: 'Service', text: '{{business_name}} in {{location}} offers {{service_name}}.' },
  { id: 'offer', label: 'Offer', text: '{{business_name}} is offering {{offer}}.' },
  { id: 'cta', label: 'Call to action', text: '{{business_name}}: {{call_to_action}}.' },
]

/**
 * Lines the saved businesses can actually speak. Each one reports how many businesses have every value it uses, and a line no business can fill
 * is left out, so choosing one never starts a batch that fails on every record.
 */
export function suggestBatchLines(records: readonly BatchRecord[]): BatchLine[] {
  if (!records.length) return []
  return LINES
    .map((l) => ({ ...l, total: records.length, ready: records.filter((r) => !validateTemplates([l.text], r.profile).some((i) => i.severity === 'missing')).length }))
    .filter((l) => l.ready > 0)
}
