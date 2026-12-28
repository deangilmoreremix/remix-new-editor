import { beforeEach, describe, expect, it } from 'vitest'
import { clearRegistryCache, lookupRegistries } from '../registryProvider'
import { EDGAR, GLEIF_FUZZY, GLEIF_RECORD, WD_ENTITY, WD_SEARCH } from '../../../../lib/bizintel/discovery/__fixtures__/registry'

// Fixtures are hand-written in the documented shapes; these tests do not verify the live APIs.
function stub(routes: Array<[RegExp, unknown | number]>) {
  const calls: Array<{ url: string; ua: string }> = []
  const fetchImpl = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input); calls.push({ url, ua: String((init?.headers as Record<string, string>)?.['User-Agent'] ?? '') })
    const r = routes.find(([re]) => re.test(url))
    if (!r || typeof r[1] === 'number') return new Response('nope', { status: typeof r?.[1] === 'number' ? r[1] : 404 })
    return new Response(JSON.stringify(r[1]), { status: 200, headers: { 'content-type': 'application/json' } })
  }) as typeof fetch
  return { fetchImpl, calls }
}
const sleep = async () => {}

describe('lookupRegistries', () => {
  beforeEach(() => clearRegistryCache())
  it('resolves Wikidata, then GLEIF via its LEI, then EDGAR via its CIK, on fixed hosts', async () => {
    const { fetchImpl, calls } = stub([
      [/wbsearchentities/, WD_SEARCH], [/Special:EntityData\/Q95/, WD_ENTITY], [/wbgetentities/, { entities: { Q11661: { labels: { en: { value: 'information technology' } } } } }],
      [/lei-records\/5493006MHB84DD0ZWV18/, GLEIF_RECORD], [/submissions\/CIK0001652044/, EDGAR],
    ])
    const r = await lookupRegistries({ name: 'Google' }, { fetchImpl, sleep, contact: 'ops@example.test' })
    expect(r.wikidata?.qid).toBe('Q95'); expect(r.wikidata?.industries).toEqual(['information technology'])
    expect(r.gleif?.lei).toBe('5493006MHB84DD0ZWV18'); expect(r.edgar?.cik).toBe('0001652044')
    expect(new Set(calls.map((c) => new URL(c.url).hostname))).toEqual(new Set(['www.wikidata.org', 'api.gleif.org', 'data.sec.gov']))
    expect(calls.find((c) => c.url.includes('data.sec.gov'))?.ua).toContain('ops@example.test')
  })
  it('refuses a weak name match and tolerates total misses', async () => {
    const { fetchImpl } = stub([[/wbsearchentities/, WD_SEARCH], [/fuzzycompletions/, GLEIF_FUZZY]])
    const r = await lookupRegistries({ name: "Maria's Corner Bakery" }, { fetchImpl, sleep })
    expect(r.wikidata).toBeNull(); expect(r.gleif).toBeNull(); expect(r.edgar).toBeNull()
    expect(r.notes.join(' ')).toMatch(/weak match was refused/)
  })
  it('survives upstream errors and skips EDGAR without a contact', async () => {
    const { fetchImpl, calls } = stub([[/wbsearchentities/, 500], [/fuzzycompletions/, 503]])
    const r = await lookupRegistries({ name: 'Acme Plumbing', cik: '320193' }, { fetchImpl, sleep, contact: '' })
    expect(r.wikidata).toBeNull(); expect(r.notes.some((n) => /EDGAR: skipped/.test(n))).toBe(true)
    expect(calls.some((c) => c.url.includes('data.sec.gov'))).toBe(false)
  })
  it('caches a result and paces EDGAR requests', async () => {
    const { fetchImpl, calls } = stub([[/wbsearchentities/, { search: [] }], [/fuzzycompletions/, { data: [] }], [/submissions/, EDGAR]])
    const waits: number[] = []; let t = 1000
    const deps = { fetchImpl, contact: 'ops@example.test', now: () => t, sleep: async (ms: number) => { waits.push(ms); t += ms } }
    await lookupRegistries({ name: 'Alphabet Inc', cik: '1652044' }, deps)
    const n = calls.length
    await lookupRegistries({ name: 'Alphabet Inc', cik: '1652044' }, deps)
    expect(calls.length).toBe(n)
    const r2 = await lookupRegistries({ name: 'Alphabet Inc', cik: '1652044' }, deps)
    expect(r2.edgar?.name).toBe('Alphabet Inc.')
    await expect(lookupRegistries({ name: 'ab' })).resolves.toMatchObject({ notes: ['name too short to search registries'] })
  })
})
