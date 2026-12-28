/**
 * Pure parsers for registry responses (Wikidata, GLEIF, SEC EDGAR). Each is tolerant: any shape it does
 * not recognise yields null / an empty list, never a throw. Registry data exists only for companies those
 * registries cover (large, listed or legally-identified entities), so a miss is the normal result for a
 * neighbourhood business.
 */

export interface RegistryCandidate { id: string; name: string; description?: string; url: string }

export interface WikidataEntity {
  qid: string
  label?: string
  description?: string
  website?: string
  inception?: string
  employees?: number
  lei?: string
  cik?: string
  industryIds: string[]
  headquartersIds: string[]
  countryIds: string[]
  url: string
}
export interface GleifRecord {
  lei: string
  legalName?: string
  status?: string
  jurisdiction?: string
  category?: string
  legalForm?: string
  legalAddress?: string
  headquartersAddress?: string
  registrationStatus?: string
  initialRegistrationDate?: string
  nextRenewalDate?: string
  url: string
}
export interface EdgarCompany {
  cik: string
  name?: string
  sic?: string
  sicDescription?: string
  tickers: string[]
  exchanges: string[]
  stateOfIncorporation?: string
  fiscalYearEnd?: string
  entityType?: string
  businessAddress?: string
  recentFilings: Array<{ form: string; filingDate: string; accessionNumber: string }>
  url: string
}

type Json = Record<string, unknown>
const obj = (v: unknown): Json | null => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Json) : null)
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : [])
const s = (v: unknown): string | undefined => (typeof v === 'string' && v.trim() ? v.trim() : undefined)

export const isQid = (v: string) => /^Q[1-9]\d{0,12}$/.test(v)
export const isLei = (v: string) => /^[A-Z0-9]{20}$/.test(v)
export const normalizeCik = (v: string | number): string | null => {
  const d = String(v ?? '').replace(/\D/g, '')
  return d && d.length <= 10 ? d.padStart(10, '0') : null
}

export function parseWikidataSearch(json: unknown): RegistryCandidate[] {
  return arr(obj(json)?.search).flatMap((r) => {
    const o = obj(r); const id = s(o?.id); const name = s(o?.label) ?? s(o?.match && obj(o.match)?.text)
    return o && id && isQid(id) && name ? [{ id, name, ...(s(o.description) ? { description: s(o.description) } : {}), url: `https://www.wikidata.org/wiki/${id}` }] : []
  })
}

const claimValues = (claims: Json | null, prop: string): unknown[] =>
  arr(claims?.[prop]).flatMap((c) => {
    const o = obj(c); const snak = obj(o?.mainsnak)
    return o?.rank === 'deprecated' || snak?.snaktype !== 'value' ? [] : [obj(snak.datavalue)?.value]
  })
const claimString = (claims: Json | null, prop: string): string | undefined => claimValues(claims, prop).map(s).find(Boolean)
const claimIds = (claims: Json | null, prop: string): string[] => claimValues(claims, prop).map((v) => s(obj(v)?.id)).filter((x): x is string => !!x && isQid(x))

/** Special:EntityData/<Q>.json  (or wbgetentities) -> a compact entity. */
export function parseWikidataEntity(json: unknown, qid: string): WikidataEntity | null {
  const e = obj(obj(obj(json)?.entities)?.[qid])
  if (!e) return null
  const claims = obj(e.claims)
  const en = (k: string) => s(obj(obj(e[k])?.en)?.value)
  const emp = Number(s(obj(claimValues(claims, 'P1128')[0])?.amount)?.replace('+', ''))
  const inception = s(obj(claimValues(claims, 'P571')[0])?.time)?.replace(/^\+/, '').slice(0, 10)
  return {
    qid, label: en('labels'), description: en('descriptions'), website: claimString(claims, 'P856'),
    ...(inception ? { inception } : {}), ...(Number.isFinite(emp) && emp > 0 ? { employees: emp } : {}),
    lei: claimString(claims, 'P1278'), cik: claimString(claims, 'P5531'),
    industryIds: claimIds(claims, 'P452'), headquartersIds: claimIds(claims, 'P159'), countryIds: claimIds(claims, 'P17'),
    url: `https://www.wikidata.org/wiki/${qid}`,
  }
}

/** wbgetentities&props=labels response -> id -> English label. */
export function parseWikidataLabels(json: unknown): Record<string, string> {
  const out: Record<string, string> = {}
  for (const [id, v] of Object.entries(obj(obj(json)?.entities) ?? {})) {
    const l = s(obj(obj(obj(v)?.labels)?.en)?.value)
    if (l) out[id] = l
  }
  return out
}

export function parseGleifFuzzy(json: unknown): Array<{ lei: string; name: string }> {
  return arr(obj(json)?.data).flatMap((r) => {
    const o = obj(r)
    const name = s(obj(o?.attributes)?.value)
    const lei = s(obj(obj(obj(o?.relationships)?.['lei-records'])?.data)?.id)
    return name && lei && isLei(lei) ? [{ lei, name }] : []
  })
}

const addr = (a: unknown): string | undefined => {
  const o = obj(a); if (!o) return undefined
  const lines = [...arr(o.addressLines).map(s), s(o.city), s(o.region), s(o.postalCode), s(o.country)].filter(Boolean)
  return lines.length ? lines.join(', ') : undefined
}
export function parseGleifRecord(json: unknown): GleifRecord | null {
  const d = obj(obj(json)?.data); const lei = s(d?.id)
  if (!d || !lei || !isLei(lei)) return null
  const a = obj(d.attributes); const ent = obj(a?.entity); const reg = obj(a?.registration)
  return {
    lei, legalName: s(obj(ent?.legalName)?.name), status: s(ent?.status), jurisdiction: s(ent?.jurisdiction), category: s(ent?.category),
    legalForm: s(obj(ent?.legalForm)?.id) ?? s(obj(ent?.legalForm)?.other),
    legalAddress: addr(ent?.legalAddress), headquartersAddress: addr(ent?.headquartersAddress),
    registrationStatus: s(reg?.status), initialRegistrationDate: s(reg?.initialRegistrationDate)?.slice(0, 10), nextRenewalDate: s(reg?.nextRenewalDate)?.slice(0, 10),
    url: `https://search.gleif.org/#/record/${lei}`,
  }
}

export function parseEdgarSubmissions(json: unknown): EdgarCompany | null {
  const o = obj(json); const cik = normalizeCik(s(o?.cik) ?? String(o?.cik ?? ''))
  if (!o || !cik) return null
  const recent = obj(obj(o.filings)?.recent)
  const forms = arr(recent?.form); const dates = arr(recent?.filingDate); const accs = arr(recent?.accessionNumber)
  const recentFilings: EdgarCompany['recentFilings'] = []
  for (let i = 0; i < Math.min(forms.length, 5); i++) {
    const form = s(forms[i]); const filingDate = s(dates[i]); const accessionNumber = s(accs[i])
    if (form && filingDate && accessionNumber) recentFilings.push({ form, filingDate, accessionNumber })
  }
  return {
    cik, name: s(o.name), sic: s(o.sic), sicDescription: s(o.sicDescription),
    tickers: arr(o.tickers).map(s).filter((x): x is string => !!x), exchanges: arr(o.exchanges).map(s).filter((x): x is string => !!x),
    stateOfIncorporation: s(o.stateOfIncorporation), fiscalYearEnd: s(o.fiscalYearEnd), entityType: s(o.entityType),
    businessAddress: addr(obj(obj(o.addresses)?.business)), recentFilings,
    url: `https://www.sec.gov/cgi-bin/browse-edgar?action=getcompany&CIK=${cik}`,
  }
}

const norm = (v: string) => v.toLowerCase().replace(/['\u2019]/g, '').replace(/&/g, ' and ').replace(/\b(inc|incorporated|llc|ltd|limited|corp|corporation|co|company|plc|gmbh|sa|the)\b\.?/g, ' ').replace(/[^a-z0-9]+/g, ' ').trim()
/** Dice coefficient on character bigrams of normalised names: 1 = identical. Used to refuse weak registry matches. */
export function nameSimilarity(a: string, b: string): number {
  const x = norm(a); const y = norm(b)
  if (!x || !y) return 0
  if (x === y) return 1
  const grams = (t: string) => { const m = new Map<string, number>(); for (let i = 0; i < t.length - 1; i++) { const g = t.slice(i, i + 2); m.set(g, (m.get(g) ?? 0) + 1) } return m }
  const gx = grams(x); const gy = grams(y); let hit = 0
  for (const [g, n] of gx) hit += Math.min(n, gy.get(g) ?? 0)
  const total = Math.max(1, x.length - 1) + Math.max(1, y.length - 1)
  return (2 * hit) / total
}

/** What a registry lookup returns (built by the server provider, shown by the UI). */
export interface RegistryResult {
  query: { name: string; website?: string; cik?: string }
  wikidata: (WikidataEntity & { industries?: string[]; headquarters?: string[]; countries?: string[]; matchScore: number }) | null
  gleif: (GleifRecord & { matchScore: number }) | null
  edgar: EdgarCompany | null
  /** One note per registry that did not return a record (miss, refused weak match, error, or not configured). */
  notes: string[]
  /** Everything here was read from the named registries: it is discovered, not inferred. */
  sources: string[]
}

