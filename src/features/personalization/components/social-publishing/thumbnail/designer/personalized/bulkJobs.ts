/**
 * Keeps the last Bulk batch in this browser (IndexedDB, the same store the saved designs use) so a reload, a closed tab or
 * a crash does not lose it. What is kept: the contact list and how its columns were matched, the wording, per-contact
 * edits, the layout and size, and every finished picture (as the file itself, never a temporary link). A row that was
 * still being made when the page went away is simply not in `rows`, so Resume makes it and leaves the finished ones alone.
 * One batch is kept; starting another replaces it.
 *
 * A batch made from one of your own templates (a saved design with {{fields}}) keeps its OWN COPY of that template (`custom`), taken when the
 * batch was started, and `templateId` is `custom:<name>`. So Resume re-draws the rest with exactly the design the finished pictures were
 * drawn with, even if you later edit the saved template or delete it. The manifest names the template. If the copy is damaged the batch
 * is reported as unusable (never guessed from whatever the saved template looks like now).
 */
import { sanitizeProject, type DesignProject } from '../model'
import type { HistoryKV } from './exportHistory'
import { designStore } from './savedDesigns'

export const JOB_KEY = 'thumbnail-bulk-job-v1'
/** Finished pictures above this many bytes are not kept (those rows just show as not made after a reload). */
export const MAX_KEPT_BYTES = 120 * 1024 * 1024

export const CUSTOM_PREFIX = 'custom:'
/** The copy of your own template a batch was started with (fonts: uploaded brand fonts it uses, family -> data URL). */
export interface JobCustom { name: string; project: DesignProject; fonts?: Record<string, string> }
/** Largest template copy kept with a batch (it can hold uploaded pictures as data links). Above this the batch is simply not kept. */
export const MAX_CUSTOM_BYTES = 24 * 1024 * 1024

export type JobFormat = 'image/png' | 'image/jpeg' | 'image/webp'

export interface JobRow { status: 'done' | 'failed'; error?: string; blob?: Blob; width?: number; height?: number; note?: string }

export interface BulkJob {
  v: 1
  id: string
  templateId: string
  width: number
  height: number
  /** The campaign details carried over from the open design (presenter, brand font, wording), as plain data. */
  base: Record<string, unknown> | null
  /** Set when `templateId` starts with `custom:`; null there means the stored copy was damaged (the batch cannot be resumed). */
  custom?: JobCustom | null
  text: string
  mapping: Record<string, string | null>
  wording: { headline: string; subtitle: string }
  overrides: Record<string, Record<string, string>>
  removed: string[]
  format: JobFormat
  rows: Record<string, JobRow>
  createdAt: number
  updatedAt: number
}

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)
const str = (v: unknown, max = 200_000) => (typeof v === 'string' ? v.slice(0, max) : '')
const FORMATS: JobFormat[] = ['image/png', 'image/jpeg', 'image/webp']

/** Reads whatever was stored and returns a batch that is safe to use, or null. Unknown or damaged parts are dropped, never guessed. */
export function sanitizeJob(raw: unknown): BulkJob | null {
  if (!isObj(raw) || raw.v !== 1 || typeof raw.id !== 'string' || typeof raw.templateId !== 'string') return null
  const text = str(raw.text, 6_000_000)
  if (!text) return null
  const mapping: BulkJob['mapping'] = {}
  if (isObj(raw.mapping)) for (const [k, v] of Object.entries(raw.mapping)) mapping[k.slice(0, 200)] = typeof v === 'string' ? v : null
  const overrides: BulkJob['overrides'] = {}
  if (isObj(raw.overrides)) for (const [k, v] of Object.entries(raw.overrides)) if (isObj(v)) overrides[k] = Object.fromEntries(Object.entries(v).filter(([, x]) => typeof x === 'string').map(([f, x]) => [f, String(x).slice(0, 2000)]))
  const rows: BulkJob['rows'] = {}
  if (isObj(raw.rows)) {
    for (const [k, v] of Object.entries(raw.rows)) {
      if (!isObj(v)) continue
      if (v.status === 'done' && v.blob instanceof Blob && v.blob.size > 0) rows[k] = { status: 'done', blob: v.blob, width: Number(v.width) || 0, height: Number(v.height) || 0, note: str(v.note, 500) }
      else if (v.status === 'failed') rows[k] = { status: 'failed', error: str(v.error, 300) || 'Could not be made.' }
    }
  }
  const w = isObj(raw.wording) ? raw.wording : {}
  let custom: JobCustom | null | undefined
  if (raw.templateId.startsWith(CUSTOM_PREFIX)) {
    const c = isObj(raw.custom) ? raw.custom : null
    const project = c ? sanitizeProject(c.project) : null
    const fonts = c && isObj(c.fonts) ? Object.fromEntries(Object.entries(c.fonts).filter(([, v]) => typeof v === 'string').map(([k, v]) => [k.slice(0, 200), String(v)])) : undefined
    // A copy that lost a layer in sanitising (damaged) is rejected whole: Resume would otherwise draw the batch without that layer.
    const storedLayers = c && isObj(c.project) && Array.isArray(c.project.layers) ? c.project.layers.length : -1
    const intact = !!project && storedLayers === project.layers.length
    custom = c && project && intact ? { name: str(c.name, 200) || raw.templateId.slice(CUSTOM_PREFIX.length), project, ...(fonts && Object.keys(fonts).length ? { fonts } : {}) } : null
  }
  return {
    v: 1, id: raw.id, templateId: raw.templateId,
    width: Math.max(16, Number(raw.width) || 1280), height: Math.max(16, Number(raw.height) || 720),
    base: isObj(raw.base) ? raw.base : null,
    ...(custom !== undefined ? { custom } : {}),
    text, mapping, wording: { headline: str(w.headline, 300), subtitle: str(w.subtitle, 300) },
    overrides, removed: Array.isArray(raw.removed) ? raw.removed.filter((x): x is string => typeof x === 'string').slice(0, 5000) : [],
    format: FORMATS.includes(raw.format as JobFormat) ? (raw.format as JobFormat) : 'image/png',
    rows, createdAt: Number(raw.createdAt) || Date.now(), updatedAt: Number(raw.updatedAt) || Date.now(),
  }
}

/** Keeps pictures until the size cap is reached (in row order); the rest are left out and will be made again. */
export function capRows(rows: BulkJob['rows'], cap = MAX_KEPT_BYTES): BulkJob['rows'] {
  let used = 0
  const out: BulkJob['rows'] = {}
  for (const [k, r] of Object.entries(rows)) {
    if (r.status === 'done' && r.blob) { if (used + r.blob.size > cap) continue; used += r.blob.size }
    out[k] = r
  }
  return out
}

let chain: Promise<unknown> = Promise.resolve()
const serial = <T,>(fn: () => Promise<T>): Promise<T> => { const p = chain.then(fn, fn); chain = p.catch(() => undefined); return p }

export function saveJob(job: BulkJob, kv?: HistoryKV): Promise<boolean> {
  return serial(async () => {
    try { const store = kv ?? (await designStore()); await store.set(JOB_KEY, { ...job, rows: capRows(job.rows), updatedAt: Date.now() }); return true } catch { return false }
  })
}

export async function loadJob(kv?: HistoryKV): Promise<BulkJob | null> {
  try { return sanitizeJob(await (kv ?? (await designStore())).get(JOB_KEY)) } catch { return null }
}

export function clearJob(kv?: HistoryKV): Promise<void> {
  return serial(async () => { try { await (kv ?? (await designStore())).set(JOB_KEY, null) } catch { /* nothing to clear */ } })
}

/** How far along a stored batch is, for the "Resume" line. `total` counts the people still in the list. */
export function jobProgress(job: BulkJob, total: number): { done: number; failed: number; left: number } {
  const done = Object.values(job.rows).filter((r) => r.status === 'done').length
  const failed = Object.values(job.rows).filter((r) => r.status === 'failed').length
  return { done, failed, left: Math.max(0, total - done - failed) }
}

/** The id a batch stores for one of your own templates. */
export const customJobId = (name: string): string => `${CUSTOM_PREFIX}${name}`

/** How the saved template of that name compares with the copy a batch holds: same, edited since, or deleted. Used for the Resume message only. */
/** JSON with the keys sorted, so two equivalent projects compare equal whatever order their keys were written in. */
const canonical = (v: unknown): string => JSON.stringify(v, (_k, x) => (x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.entries(x as Record<string, unknown>).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))) : x))

export function customTemplateState(copy: DesignProject, current: DesignProject | null | undefined): 'same' | 'changed' | 'deleted' {
  if (!current) return 'deleted'
  try { return canonical(copy) === canonical(current) ? 'same' : 'changed' } catch { return 'changed' }
}
