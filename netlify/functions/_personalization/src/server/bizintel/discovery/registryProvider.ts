/**
 * Registry enrichment: Wikidata, GLEIF and SEC EDGAR. Server side only, fixed hosts (the only variable
 * parts of a URL are an encoded search string and validated identifiers), tolerant of misses (most local
 * businesses are in none of these), responses cached, and each host paced. A weak name match is refused:
 * a wrong company is worse than no company.
 */
import {
  isLei, isQid, nameSimilarity, normalizeCik, parseEdgarSubmissions, parseGleifFuzzy, parseGleifRecord, parseWikidataEntity, parseWikidataLabels, parseWikidataSearch,
  type EdgarCompany, type WikidataEntity, type RegistryResult,
} from '../../../lib/bizintel/discovery/registryParsers'

export const REGISTRY_HOSTS = { wikidata: 'www.wikidata.org', gleif: 'api.gleif.org', edgar: 'data.sec.gov' } as const
export const MIN_NAME_SIMILARITY = 0.85
const MAX_BYTES = 3_000_000
const TIMEOUT_MS = 8_000
const CACHE_TTL_MS = 24 * 60 * 60 * 1000
/** SEC fair-access limit is 10 requests per second; we stay well under it. */
export const EDGAR_MIN_INTERVAL_MS = 150

export type { RegistryResult }

export interface RegistryDeps {
  fetchImpl?: typeof fetch
  now?: () => number
  sleep?: (ms: number) => Promise<void>
  /** Contact for the SEC User-Agent (a descriptive UA with a contact is required by the SEC). Default: BIZINTEL_CONTACT_EMAIL. */
  contact?: string
}

const cache = new Map<string, { at: number; value: RegistryResult }>()
const lastCall = new Map<string, number>()
export const clearRegistryCache = () => { cache.clear(); lastCall.clear() }

async function paced(host: string, minMs: number, deps: RegistryDeps) {
  const now = deps.now ?? Date.now
  const wait = (lastCall.get(host) ?? 0) + minMs - now()
  if (wait > 0) await (deps.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms))))(wait)
  lastCall.set(host, now())
}

async function getJson(url: string, host: string, minMs: number, headers: Record<string, string>, deps: RegistryDeps): Promise<unknown | null> {
  if (new URL(url).hostname !== host) return null
  await paced(host, minMs, deps)
  try {
    const res = await (deps.fetchImpl ?? fetch)(url, { signal: AbortSignal.timeout(TIMEOUT_MS), headers: { Accept: 'application/json', ...headers }, redirect: 'error' })
    if (!res.ok) return null
    const len = Number(res.headers.get('content-length') ?? 0)
    if (len > MAX_BYTES) return null
    const text = await res.text()
    return text.length > MAX_BYTES ? null : JSON.parse(text)
  } catch { return null }
}

const hostOf = (u?: string) => { try { return new URL(/^https?:/i.test(u ?? '') ? (u as string) : `https://${u}`).hostname.replace(/^www\./, '').toLowerCase() } catch { return '' } }

export async function lookupRegistries(input: { name: string; website?: string; cik?: string }, deps: RegistryDeps = {}): Promise<RegistryResult> {
  const name = String(input.name ?? '').replace(/\s+/g, ' ').trim().slice(0, 120)
  const result: RegistryResult = { query: { name, ...(input.website ? { website: input.website } : {}), ...(input.cik ? { cik: input.cik } : {}) }, wikidata: null, gleif: null, edgar: null, notes: [], sources: [] }
  if (name.length < 3) { result.notes.push('name too short to search registries'); return result }
  const key = `${name.toLowerCase()}|${hostOf(input.website)}|${input.cik ?? ''}`
  const now = deps.now ?? Date.now
  const hit = cache.get(key)
  if (hit && now() - hit.at < CACHE_TTL_MS) return hit.value
  if (cache.size > 500) cache.clear()
  const UA = 'SmartVideo-BizIntel/1.0 (registry lookup; low volume)'
  const ua = { 'User-Agent': UA }
  let lei: string | undefined
  let cik = input.cik ? normalizeCik(input.cik) : null

  // ---- Wikidata: search, accept only a close name match (a website match lets a slightly looser name pass), then read the entity.
  try {
    const q = new URLSearchParams({ action: 'wbsearchentities', search: name, language: 'en', type: 'item', limit: '5', format: 'json', origin: '*' })
    const found = parseWikidataSearch(await getJson(`https://${REGISTRY_HOSTS.wikidata}/w/api.php?${q}`, REGISTRY_HOSTS.wikidata, 200, ua, deps))
    const ranked = found.map((c) => ({ c, score: nameSimilarity(name, c.name) })).sort((a, b) => b.score - a.score)
    let chosen: { c: (typeof found)[number]; score: number; entity: WikidataEntity } | null = null
    for (const r of ranked.slice(0, 3)) {
      if (r.score < 0.7 || !isQid(r.c.id)) continue
      const ent = parseWikidataEntity(await getJson(`https://${REGISTRY_HOSTS.wikidata}/wiki/Special:EntityData/${r.c.id}.json`, REGISTRY_HOSTS.wikidata, 200, ua, deps), r.c.id)
      if (!ent) continue
      const siteMatch = !!input.website && !!ent.website && hostOf(ent.website) === hostOf(input.website)
      if (r.score >= MIN_NAME_SIMILARITY || (siteMatch && r.score >= 0.7)) { chosen = { ...r, entity: ent }; break }
    }
    if (chosen) {
      const ids = [...new Set([...chosen.entity.industryIds, ...chosen.entity.headquartersIds, ...chosen.entity.countryIds])].slice(0, 15)
      const labels = ids.length ? parseWikidataLabels(await getJson(`https://${REGISTRY_HOSTS.wikidata}/w/api.php?${new URLSearchParams({ action: 'wbgetentities', ids: ids.join('|'), props: 'labels', languages: 'en', format: 'json', origin: '*' })}`, REGISTRY_HOSTS.wikidata, 200, ua, deps)) : {}
      const lab = (a: string[]) => a.map((i) => labels[i]).filter(Boolean)
      result.wikidata = { ...chosen.entity, industries: lab(chosen.entity.industryIds), headquarters: lab(chosen.entity.headquartersIds), countries: lab(chosen.entity.countryIds), matchScore: Math.round(chosen.score * 100) / 100 }
      result.sources.push(chosen.entity.url)
      if (chosen.entity.lei && isLei(chosen.entity.lei.toUpperCase())) lei = chosen.entity.lei.toUpperCase()
      if (!cik && chosen.entity.cik) cik = normalizeCik(chosen.entity.cik)
    } else result.notes.push(found.length ? 'Wikidata: no close name match (a weak match was refused)' : 'Wikidata: no entity found')
  } catch { result.notes.push('Wikidata: lookup failed') }

  // ---- GLEIF: use the LEI Wikidata gave, else fuzzy-complete on the legal name.
  try {
    let matchScore = lei ? 1 : 0
    if (!lei) {
      const q = new URLSearchParams({ field: 'entity.legalName', q: name })
      const cands = parseGleifFuzzy(await getJson(`https://${REGISTRY_HOSTS.gleif}/api/v1/fuzzycompletions?${q}`, REGISTRY_HOSTS.gleif, 150, ua, deps))
      const best = cands.map((c) => ({ c, score: nameSimilarity(name, c.name) })).sort((a, b) => b.score - a.score)[0]
      if (best && best.score >= MIN_NAME_SIMILARITY) { lei = best.c.lei; matchScore = best.score }
      else result.notes.push(cands.length ? 'GLEIF: no close name match (a weak match was refused)' : 'GLEIF: no legal entity found')
    }
    if (lei) {
      const rec = parseGleifRecord(await getJson(`https://${REGISTRY_HOSTS.gleif}/api/v1/lei-records/${lei}`, REGISTRY_HOSTS.gleif, 150, ua, deps))
      if (rec) { result.gleif = { ...rec, matchScore: Math.round(matchScore * 100) / 100 }; result.sources.push(rec.url) } else result.notes.push('GLEIF: record could not be read')
    }
  } catch { result.notes.push('GLEIF: lookup failed') }

  // ---- SEC EDGAR: only when a CIK is known (from the caller or Wikidata). Needs a descriptive User-Agent with a contact.
  if (!cik) result.notes.push('SEC EDGAR: skipped (no CIK known; not an SEC registrant, or not on Wikidata)')
  else {
    const contact = deps.contact ?? process.env.BIZINTEL_CONTACT_EMAIL
    if (!contact) result.notes.push('SEC EDGAR: skipped (set BIZINTEL_CONTACT_EMAIL so requests identify a contact, as the SEC requires)')
    else {
      try {
        const sub = parseEdgarSubmissions(await getJson(`https://${REGISTRY_HOSTS.edgar}/submissions/CIK${cik}.json`, REGISTRY_HOSTS.edgar, EDGAR_MIN_INTERVAL_MS, { 'User-Agent': `SmartVideo BizIntel ${contact}` }, deps))
        if (sub) { result.edgar = sub; result.sources.push(sub.url) } else result.notes.push('SEC EDGAR: no submissions for that CIK')
      } catch { result.notes.push('SEC EDGAR: lookup failed') }
    }
  }
  cache.set(key, { at: now(), value: result })
  return result
}
