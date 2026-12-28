import { describe, it, expect, vi } from 'vitest'
import { batchRecordsFromClients, suggestBatchLines } from '../localAI/batch/clientRecords'
import { BatchPersonalizationQueue, memoryQueueStore } from '../localAI/batch/BatchPersonalizationQueue'
import { speechProcessor, memoryBlobStore } from '../localAI/batch/speechBatch'
import { resolveTemplate } from '../registry/variableRegistry'
import { SAVED_PROFILE_SCHEMA_VERSION } from '../savedProfile'

const saved = (host: string, profile: Record<string, unknown>) => ({ schemaVersion: SAVED_PROFILE_SCHEMA_VERSION, host, savedAt: '2026-12-10T00:00:00Z', profile })

const Z = 'https://zedplumbing.example/'
const P = 'https://pinedental.example/'
const clients = [
  {
    id: 'a', businessName: 'Zed Plumbing', name: 'Zoe Zed', website: 'https://zedplumbing.example',
    savedProfile: saved('zedplumbing.example', {
      services: [{ name: 'Drain cleaning', source_url: Z }], locations: [{ city: 'Austin', source_url: Z }],
      offers: [{ text: '10% off first visit', source_url: Z }], ctas: [{ text: 'Book a visit', intent: 'booking', url: 'https://zedplumbing.example/book', source_url: Z }],
    }),
  },
  {
    id: 'b', businessName: 'Pine Dental', name: 'Pat Pine', website: 'https://pinedental.example',
    savedProfile: saved('pinedental.example', { products: [{ name: 'Teeth whitening', source_url: P }], locations: [{ city: 'Denver', source_url: P }] }),
  },
  { id: 'c', businessName: 'Plain Bakery', name: 'Pam Plain', website: 'https://plainbakery.example' },
]

describe('saved businesses feeding the batch speech queue', () => {
  it('gives every business its own facts from its saved website profile', () => {
    const [a, b, c] = batchRecordsFromClients(clients)
    expect(a.profile?.variables).toMatchObject({ businessName: 'Zed Plumbing', serviceName: 'Drain cleaning', location: 'Austin', offer: '10% off first visit', callToAction: 'Book a visit' })
    expect(b.profile?.variables).toMatchObject({ businessName: 'Pine Dental', productName: 'Teeth whitening', location: 'Denver' })
    expect(b.profile?.variables?.offer).toBeUndefined()
    expect(c.profile?.variables?.offer).toBeUndefined()
    expect(c.profile?.variables?.location).toBeUndefined()
  })

  it('never lets one business inherit another one’s facts, and skips entries with no id', () => {
    const records = batchRecordsFromClients([...clients, null, undefined, { businessName: 'No id' }])
    expect(records.map((r) => r.id)).toEqual(['a', 'b', 'c'])
    expect(records[1].profile?.variables?.serviceName).toBeUndefined()
    expect(records[0].profile?.variables?.productName).toBeUndefined()
  })

  it('ignores a saved profile that belongs to a different website', () => {
    const [r] = batchRecordsFromClients([{ id: 'x', businessName: 'Moved Co', website: 'https://new.example', savedProfile: saved('old.example', { offers: [{ text: 'Old offer', source_url: 'https://old.example/' }] }) }])
    expect(r.profile?.variables?.offer).toBeUndefined()
  })

  it('offers only lines that at least one business can speak, with how many can', () => {
    const lines = suggestBatchLines(batchRecordsFromClients(clients))
    const by = Object.fromEntries(lines.map((l) => [l.id, l]))
    expect(by.intro.ready).toBe(3)
    expect(by.offer.ready).toBe(1)
    expect(by.service.ready).toBe(1)
    expect(by.product.ready).toBe(1)
    expect(by.cta.ready).toBe(1)
    expect(lines.every((l) => l.total === 3)).toBe(true)
    expect(suggestBatchLines(batchRecordsFromClients([clients[2]])).map((l) => l.id)).toEqual(['intro'])
    expect(suggestBatchLines([])).toEqual([])
  })

  it('speaks each business its own offer, and fails only the business that has none', async () => {
    const records = batchRecordsFromClients(clients)
    const line = suggestBatchLines(records).find((l) => l.id === 'offer')!.text
    const synthesize = vi.fn(async (r: { script: string; profile: Parameters<typeof resolveTemplate>[1] }) => ({
      samples: new Float32Array(2400).fill(0.2), sampleRate: 24000, durationSec: 0.1, spokenText: resolveTemplate(r.script, r.profile).text,
    }))
    const q = new BatchPersonalizationQueue({ store: memoryQueueStore(), maxRetries: 0, processor: speechProcessor({ engine: { synthesize } as never, blobs: memoryBlobStore(), script: line, batchId: 'bx' }) })
    q.add(records)
    q.start()
    for (let i = 0; i < 200 && q.getState() === 'running'; i++) await new Promise((r) => setTimeout(r, 5))
    const jobs = q.getJobs()
    expect(jobs.find((j) => j.recordId === 'a')?.result).toMatchObject({ spokenText: 'Zed Plumbing is offering 10% off first visit.' })
    expect(jobs.find((j) => j.recordId === 'b')).toMatchObject({ status: 'failed', error: 'Missing offer' })
    expect(jobs.find((j) => j.recordId === 'c')).toMatchObject({ status: 'failed', error: 'Missing offer' })
    expect(synthesize).toHaveBeenCalledTimes(1)
  })
})
