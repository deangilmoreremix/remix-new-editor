/**
 * Date-aware seasons and holidays for the content planner. Pure and deterministic: every date is computed in UTC from
 * the year, with no network and no clock. Lunar and religious holidays whose dates move (Diwali, Eid, Lunar New Year,
 * Hanukkah) are deliberately not guessed; add them by hand.
 */
export type Region = 'US' | 'CA' | 'UK' | 'IE' | 'AU' | 'NZ' | 'ZA' | 'IN' | 'GLOBAL'
export const REGIONS: Array<{ id: Region; label: string }> = [
  { id: 'GLOBAL', label: 'Global / not sure' }, { id: 'US', label: 'United States' }, { id: 'CA', label: 'Canada' }, { id: 'UK', label: 'United Kingdom' },
  { id: 'IE', label: 'Ireland' }, { id: 'AU', label: 'Australia' }, { id: 'NZ', label: 'New Zealand' }, { id: 'ZA', label: 'South Africa' }, { id: 'IN', label: 'India' },
]
export const SOUTHERN: ReadonlySet<Region> = new Set<Region>(['AU', 'NZ', 'ZA'])

export type OccasionKind = 'holiday' | 'shopping' | 'awareness' | 'season'
export interface Occasion { id: string; name: string; date: string; kind: OccasionKind; /** Days of lead time a promotion usually needs. */ leadDays: number; angle: string }

const pad = (n: number): string => String(n).padStart(2, '0')
export const iso = (d: Date): string => `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`
export const parseIso = (s: string): Date => {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s)
  if (!m) throw new Error(`Invalid date: ${s}`)
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]))
  if (iso(d) !== `${m[1]}-${m[2]}-${m[3]}`) throw new Error(`Invalid date: ${s}`)
  return d
}
export const addDays = (d: Date, n: number): Date => new Date(d.getTime() + n * 86_400_000)
const ymd = (y: number, m: number, day: number): Date => new Date(Date.UTC(y, m - 1, day))

/** nth (1-based) given weekday (0=Sun) of a month; n=-1 for the last. */
export function nthWeekday(year: number, month: number, weekday: number, n: number): Date {
  if (n > 0) {
    const first = ymd(year, month, 1)
    return addDays(first, ((weekday - first.getUTCDay() + 7) % 7) + (n - 1) * 7)
  }
  const last = ymd(year, month + 1, 0)
  return addDays(last, -((last.getUTCDay() - weekday + 7) % 7))
}

/** Western Easter Sunday (anonymous Gregorian algorithm). */
export function easterSunday(year: number): Date {
  const a = year % 19, b = Math.floor(year / 100), c = year % 100, d = Math.floor(b / 4), e = b % 4
  const f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30
  const i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451)
  const month = Math.floor((h + l - 7 * m + 114) / 31), day = ((h + l - 7 * m + 114) % 31) + 1
  return ymd(year, month, day)
}

const occ = (id: string, name: string, d: Date, kind: OccasionKind, leadDays: number, angle: string): Occasion => ({ id, name, date: iso(d), kind, leadDays, angle })

export function occasionsForYear(year: number, region: Region): Occasion[] {
  const out: Occasion[] = []
  const easter = easterSunday(year)
  out.push(occ('new-year', 'New Year', ymd(year, 1, 1), 'holiday', 10, 'fresh starts and goals'))
  out.push(occ('valentines', 'Valentine’s Day', ymd(year, 2, 14), 'shopping', 21, 'gifts, couples and treating someone'))
  out.push(occ('easter', 'Easter', easter, 'holiday', 21, 'family gatherings and spring treats'))
  const mothersDay = region === 'UK' || region === 'IE' ? addDays(easter, -21) : nthWeekday(year, 5, 0, 2)
  out.push(occ('mothers-day', region === 'UK' ? 'Mothering Sunday' : 'Mother’s Day', mothersDay, 'shopping', 28, 'thanking the mothers and carers in customers’ lives'))
  out.push(occ('fathers-day', 'Father’s Day', region === 'AU' || region === 'NZ' ? nthWeekday(year, 9, 0, 1) : nthWeekday(year, 6, 0, 3), 'shopping', 28, 'thanking the fathers and father figures in customers’ lives'))
  if (region === 'US') {
    out.push(occ('memorial-day', 'Memorial Day weekend', nthWeekday(year, 5, 1, -1), 'shopping', 14, 'long-weekend offers and the start of summer'))
    out.push(occ('independence-day', 'Independence Day', ymd(year, 7, 4), 'holiday', 14, 'summer gatherings'))
    out.push(occ('labor-day', 'Labor Day', nthWeekday(year, 9, 1, 1), 'shopping', 14, 'end-of-summer long weekend'))
    out.push(occ('thanksgiving', 'Thanksgiving', nthWeekday(year, 11, 4, 4), 'holiday', 21, 'gratitude and thanking customers'))
  }
  if (region === 'CA') {
    out.push(occ('canada-day', 'Canada Day', ymd(year, 7, 1), 'holiday', 14, 'summer celebration'))
    out.push(occ('thanksgiving', 'Thanksgiving (Canada)', nthWeekday(year, 10, 1, 2), 'holiday', 21, 'gratitude and thanking customers'))
  }
  if (region === 'AU') out.push(occ('australia-day', 'Australia Day', ymd(year, 1, 26), 'holiday', 14, 'summer celebration'))
  if (region === 'NZ') out.push(occ('waitangi-day', 'Waitangi Day', ymd(year, 2, 6), 'holiday', 14, 'a day to give back to the community'))
  out.push(occ('halloween', 'Halloween', ymd(year, 10, 31), 'shopping', 21, 'playful, seasonal themes'))
  if (region === 'IN') out.push(occ('republic-day', 'Republic Day', ymd(year, 1, 26), 'holiday', 14, 'community pride'))
  if (region !== 'IN') {
    const bf = region === 'US' ? addDays(nthWeekday(year, 11, 4, 4), 1) : nthWeekday(year, 11, 5, -1)
    out.push(occ('black-friday', 'Black Friday', bf, 'shopping', 21, 'the biggest offer weekend of the year'))
    out.push(occ('cyber-monday', 'Cyber Monday', addDays(bf, 3), 'shopping', 14, 'online-only offers'))
  }
  out.push(occ('christmas', 'Christmas', ymd(year, 12, 25), 'holiday', 35, 'gifts, gatherings and thank-yous'))
  if (region === 'UK' || region === 'CA' || region === 'AU' || region === 'NZ' || region === 'IE' || region === 'ZA') out.push(occ('boxing-day', 'Boxing Day', ymd(year, 12, 26), 'shopping', 14, 'post-Christmas sale'))
  out.push(occ('nye', 'New Year’s Eve', ymd(year, 12, 31), 'holiday', 14, 'celebration and a look back at the year'))
  return out
}

export interface Season { id: 'spring' | 'summer' | 'autumn' | 'winter'; name: string; start: string; end: string; angle: string }

const SEASON_ANGLE: Record<Season['id'], string> = {
  spring: 'renewal, fresh starts and spring-cleaning', summer: 'long days, holidays and being outdoors',
  autumn: 'back to routine, cosy comfort and preparing for winter', winter: 'warmth, comfort and getting ready for the festive period',
}

/** Meteorological seasons (spring = Mar-May in the north, Sep-Nov in the south). Approximate by design. */
export function seasonsAround(date: string, region: Region): Season[] {
  const y = parseIso(date).getUTCFullYear()
  const south = SOUTHERN.has(region)
  const base: Array<[Season['id'], number]> = [['spring', 3], ['summer', 6], ['autumn', 9], ['winter', 12]]
  const out: Season[] = []
  for (const yr of [y - 1, y, y + 1]) {
    for (const [id, month] of base) {
      const sid: Season['id'] = south ? ({ spring: 'autumn', summer: 'winter', autumn: 'spring', winter: 'summer' } as const)[id] : id
      const start = ymd(yr, month, 1)
      const end = addDays(ymd(yr, month + 3, 1), -1)
      out.push({ id: sid, name: sid[0].toUpperCase() + sid.slice(1), start: iso(start), end: iso(end), angle: SEASON_ANGLE[sid] })
    }
  }
  return out
}

export function seasonOn(date: string, region: Region): Season {
  return seasonsAround(date, region).find((s) => s.start <= date && date <= s.end) as Season
}

/** Occasions whose date falls in [start, end], plus those whose lead time starts inside the window. */
export function occasionsBetween(start: string, end: string, region: Region): Array<Occasion & { promoStart: string }> {
  const y0 = parseIso(start).getUTCFullYear(), y1 = parseIso(end).getUTCFullYear()
  const list: Occasion[] = []
  for (let y = y0; y <= y1 + 1; y += 1) list.push(...occasionsForYear(y, region))
  return list
    .map((o) => ({ ...o, promoStart: iso(addDays(parseIso(o.date), -o.leadDays)) }))
    .filter((o) => o.date >= start && o.promoStart <= end)
    .filter((o) => o.date <= iso(addDays(parseIso(end), 45)))
    .sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id))
}
