import { describe, expect, it } from 'vitest'
import { createResearchClient } from '../../research/client.js'
import { createRunner } from '../../research/runner.js'
import { BEAM_CONTRACT, ENRICHMENT } from './fixtures'

const resp = (status: number, body: object) => ({ ok: status >= 200 && status < 300, status, headers: { get: () => null }, json: async () => body })

describe('quick scans use the existing quick enrichment route for contact details (VO-P03)', () => {
  it('asks the existing route with the same website, and returns sourced contact facts', async () => {
    let seen: { url?: string; body?: unknown } = {}
    const client = createResearchClient({ fetchImpl: (async (url: string, init: RequestInit) => { seen = { url, body: JSON.parse(String(init.body)) }; return resp(200, { ok: true, results: [{ website: 'https://acme-plumbing.example', ok: true, enrichment: ENRICHMENT }] }) }) as never })
    const p = await client.enrich('https://acme-plumbing.example')
    expect(seen.url).toBe('/api/personalization/enrich-business'); expect(seen.body).toEqual({ websiteUrl: 'https://acme-plumbing.example' })
    expect(p.contacts.length).toBeGreaterThan(0); expect(p.contacts.every((c: { sourceUrl: string }) => /^https?:/.test(c.sourceUrl))).toBe(true)
  })
  it('a failed, refused or empty answer gives nothing and never throws', async () => {
    for (const f of [async () => { throw new Error('offline') }, async () => resp(500, {}), async () => resp(200, { ok: true, results: [{ ok: false, error: 'blocked' }] }), async () => resp(200, {})]) {
      expect(await createResearchClient({ fetchImpl: f as never }).enrich('https://x.example')).toBeNull()
    }
  })
  it('the runner merges it into a quick scan, only for quick scans, and a failing enrichment does not fail the job', async () => {
    const calls: string[] = []
    const base = {
      start: async ({ jobId }: { jobId: string }) => ({ ok: true, jobId }),
      follow: async () => ({ state: 'complete', body: { providerAttempts: ['scrapling_beam'], result: BEAM_CONTRACT } }),
      cancel: async () => ({ ok: true }),
    }
    const contacts = [{ id: '1', firstName: 'A', lastName: '', email: 'a@x.example', company: 'Acme', website: 'https://acme-plumbing.example' }]
    const run = async (depth: string, enrich: unknown) => {
      let research: Record<string, { snapshot?: { ref?: string } }> = {}; const mem = new Map<string, unknown>()
      const runner = createRunner({ client: { ...base, enrich } as never, cache: { get: (k: string) => mem.get(k) ?? null, set: (k: string, v: unknown) => { mem.set(k, v) } } as never, now: () => Date.now(), onChange: () => {}, getResearch: () => research, setResearch: (r: never) => { research = r }, getContacts: () => contacts as never })
      await runner.run({ selectedIds: ['1'], depth }); const rec = research['1'] as never
      return { rec, profile: runner.profileOf(rec) }
    }
    const withEmail = async (site: string) => { calls.push(site); return (await (async () => { const { normalizeEnrichment } = await import('../../research/profile.js'); return normalizeEnrichment({ website: site, ...ENRICHMENT, siteSignals: undefined }) })()) }
    const quick = await run('quick', withEmail)
    expect(calls).toEqual(['https://acme-plumbing.example']); expect(quick.profile.contacts.some((c: { value: { kind: string } }) => c.value.kind === 'email')).toBe(true)
    await run('deep', withEmail); expect(calls).toHaveLength(1) // deep scans do not call it
    const broken = await run('quick', async () => { throw new Error('boom') })
    expect((broken.rec as { status: string }).status).toBe('complete')
  })
})
