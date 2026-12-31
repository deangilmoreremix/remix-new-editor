/**
 * ZIP export of a finished (or partly finished) bulk batch (PM-18 / PM-26).
 *
 * Builds, from the saved batch record and the MP4 blobs in a `BatchStore`:
 *   - `manifest.json`: per row the project id, fingerprint, file name, sha256, bytes, duration, aspect, brand fields,
 *     provenance/credit lines and which archive part holds it; plus the rows that did not render and why;
 *   - `error-report.csv`: every row that has no video (failed, cancelled, still queued, invalid, duplicate), formula-safe;
 *   - `usage-report.json`: renders attempted/completed/failed and paid generation requests (always 0 in Free mode);
 *   - one or more `.zip` archives, split so no archive passes the size cap.
 *
 * The ZIP writer here is a small STORE-only writer (MP4 is already compressed), with no dependency, so it works in every
 * repo that has this file. A batch with zero completed videos produces no archive: the manifest and reports are still
 * returned, so "0 of 100" is never presented as a deliverable.
 */
import { asciiFileStem, hasNonAscii } from './downloadFileName'
import { readCell, neutralizeFormula, type FieldTarget } from './bulkVideoFactory'
import { readBlobBytes, sha256Hex, type BatchItemRecord, type BatchRecord, type BatchStore } from './bulkBatchStore'

// ---- ZIP (store only) -----------------------------------------------------------------------------------------------

const CRC_TABLE = (() => {
  const t = new Uint32Array(256)
  for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0 }
  return t
})()

export function crc32(bytes: Uint8Array, seed = 0): number {
  let c = ~seed >>> 0
  for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8)
  return ~c >>> 0
}

export interface ZipEntry { name: string; data: Blob | Uint8Array | string }
export interface ZipIndexEntry { name: string; size: number; crc32: number; offset: number }

const MAX_ZIP32 = 0xffffffff - 1024 * 1024
const enc = new TextEncoder()
const u16 = (v: number) => { const b = new Uint8Array(2); new DataView(b.buffer).setUint16(0, v, true); return b }
const u32 = (v: number) => { const b = new Uint8Array(4); new DataView(b.buffer).setUint32(0, v >>> 0, true); return b }
const concat = (parts: Uint8Array[]): Uint8Array => { const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0)); let o = 0; for (const p of parts) { out.set(p, o); o += p.length } return out }

function dosDateTime(d: Date): { time: number; date: number } {
  const y = Math.max(1980, d.getUTCFullYear())
  return { time: (d.getUTCHours() << 11) | (d.getUTCMinutes() << 5) | (d.getUTCSeconds() >> 1), date: ((y - 1980) << 9) | ((d.getUTCMonth() + 1) << 5) | d.getUTCDate() }
}

async function bytesOf(data: ZipEntry['data']): Promise<Uint8Array> {
  if (typeof data === 'string') return enc.encode(data)
  if (data instanceof Blob) return readBlobBytes(data)
  return data
}

/** Create a store-only ZIP (classic format; each archive must stay under ~4 GiB, so split with `planArchives`). Entries are streamed into a Blob. */
export async function createZip(entries: ZipEntry[], opts: { now?: Date } = {}): Promise<{ blob: Blob; index: ZipIndexEntry[] }> {
  if (entries.length > 65_000) throw new Error('Too many files for one ZIP; split the batch into several archives.')
  const { time, date } = dosDateTime(opts.now ?? new Date())
  const parts: BlobPart[] = []
  const central: Uint8Array[] = []
  const index: ZipIndexEntry[] = []
  const names = new Set<string>()
  let offset = 0
  for (const e of entries) {
    if (names.has(e.name)) throw new Error(`Duplicate file name in archive: ${e.name}`)
    names.add(e.name)
    const bytes = await bytesOf(e.data)
    const nameBytes = enc.encode(e.name)
    const crc = crc32(bytes)
    const flags = 0x0800 // UTF-8 names
    const local = concat([u32(0x04034b50), u16(20), u16(flags), u16(0), u16(time), u16(date), u32(crc), u32(bytes.length), u32(bytes.length), u16(nameBytes.length), u16(0), nameBytes])
    if (offset + local.length + bytes.length > MAX_ZIP32) throw new Error('Archive would exceed the 4 GiB ZIP limit; use a smaller size cap.')
    central.push(concat([u32(0x02014b50), u16(20), u16(20), u16(flags), u16(0), u16(time), u16(date), u32(crc), u32(bytes.length), u32(bytes.length), u16(nameBytes.length), u16(0), u16(0), u16(0), u16(0), u32(0), u32(offset), nameBytes]))
    index.push({ name: e.name, size: bytes.length, crc32: crc, offset })
    parts.push(local as BlobPart, bytes as BlobPart)
    offset += local.length + bytes.length
  }
  const cd = concat(central)
  const end = concat([u32(0x06054b50), u16(0), u16(0), u16(entries.length), u16(entries.length), u32(cd.length), u32(offset), u16(0)])
  parts.push(cd as BlobPart, end as BlobPart)
  return { blob: new Blob(parts, { type: 'application/zip' }), index }
}

// ---- Reading an MP4's own header --------------------------------------------------------------------------------------

export interface Mp4Info { durationSec: number | null; width: number | null; height: number | null }

/**
 * Duration and frame size read from the MP4's own `moov` header (mvhd + tkhd): no decoding, so it works where the browser
 * has no H.264 decoder. Returns nulls when the file is not a readable MP4; never a guess.
 */
export async function describeMp4(blob: Blob): Promise<Mp4Info> {
  const none: Mp4Info = { durationSec: null, width: null, height: null }
  const bytesAt = async (start: number, len: number) => readBlobBytes(blob.slice(start, start + len))
  try {
    let pos = 0
    while (pos + 8 <= blob.size) {
      const head = await bytesAt(pos, 16)
      const dv = new DataView(head.buffer, head.byteOffset, head.byteLength)
      let size = dv.getUint32(0)
      const type = String.fromCharCode(...head.subarray(4, 8))
      let headerLen = 8
      if (size === 1) { size = Number(dv.getBigUint64(8)); headerLen = 16 } else if (size === 0) size = blob.size - pos
      if (size < headerLen) return none
      if (type === 'moov') {
        const moov = await bytesAt(pos + headerLen, size - headerLen)
        return parseMoov(moov)
      }
      pos += size
    }
  } catch { /* unreadable: report nothing */ }
  return none
}

function parseMoov(moov: Uint8Array): Mp4Info {
  const out: Mp4Info = { durationSec: null, width: null, height: null }
  const dv = new DataView(moov.buffer, moov.byteOffset, moov.byteLength)
  const walk = (start: number, end: number, depth: number) => {
    let p = start
    while (p + 8 <= end) {
      const size = dv.getUint32(p)
      const type = String.fromCharCode(moov[p + 4], moov[p + 5], moov[p + 6], moov[p + 7])
      if (size < 8 || p + size > end) return
      const body = p + 8
      if (type === 'mvhd') {
        const v = moov[body]
        const timescale = v === 1 ? dv.getUint32(body + 20) : dv.getUint32(body + 12)
        const duration = v === 1 ? Number(dv.getBigUint64(body + 24)) : dv.getUint32(body + 16)
        if (timescale > 0) out.durationSec = Math.round((duration / timescale) * 1000) / 1000
      } else if (type === 'tkhd') {
        const v = moov[body]
        const wOff = body + (v === 1 ? 88 : 76)
        const w = dv.getUint32(wOff) / 65536, h = dv.getUint32(wOff + 4) / 65536
        if (w > 0 && h > 0 && out.width === null) { out.width = Math.round(w); out.height = Math.round(h) }
      } else if (type === 'trak' && depth < 3) walk(body, p + size, depth + 1)
      p += size
    }
  }
  walk(0, moov.length, 0)
  return out
}

// ---- Splitting ------------------------------------------------------------------------------------------------------

/** Per-file overhead of a store-only entry (local header + central record + a name copy) used when packing. */
const entryOverhead = (nameLength: number) => 30 + 46 + 2 * nameLength

/**
 * First-fit-in-order packing of files into archives no larger than `capBytes`. `reservedBytes` is room kept free in each
 * archive for the manifest and reports. A single file larger than the cap still gets its own archive (reported as `oversize`).
 */
export function planArchives(files: Array<{ name: string; bytes: number }>, capBytes: number, reservedBytes = 0): { parts: Array<Array<{ name: string; bytes: number }>>; oversize: string[] } {
  const parts: Array<Array<{ name: string; bytes: number }>> = []
  const oversize: string[] = []
  let cur: Array<{ name: string; bytes: number }> = []
  let size = reservedBytes + 22
  for (const f of files) {
    const cost = f.bytes + entryOverhead(f.name.length)
    if (reservedBytes + 22 + cost > capBytes) oversize.push(f.name)
    if (cur.length > 0 && size + cost > capBytes) { parts.push(cur); cur = []; size = reservedBytes + 22 }
    cur.push(f); size += cost
  }
  if (cur.length) parts.push(cur)
  return { parts, oversize }
}

// ---- Manifest, error report, usage report ---------------------------------------------------------------------------

const BRAND_TARGETS: FieldTarget[] = ['businessName', 'headline', 'offer', 'cta', 'phone', 'website', 'contactExtra', 'primaryColor', 'accentColor', 'textColor']
const CREDIT_COLUMN = /credit|attribution|provenance|licen[cs]e/i

export interface ManifestFile {
  row: number
  projectId: string
  fingerprint: string
  file: string
  archive: string
  bytes: number
  sha256: string
  mimeType: string
  durationSec: number | null
  nominalDurationSec: number | null
  width: number | null
  height: number | null
  aspect: string
  brand: Partial<Record<FieldTarget, string>>
  credits: string[]
  attempts: number
  renderMs: number | null
}

export interface ManifestProblem { row: number; projectId: string | null; label: string; status: string; attempts: number; error: string }

export interface BatchManifest {
  manifestVersion: 1
  batchId: string
  masterId: string
  mode: string
  generatedAt: string
  aspect: string
  counts: { rows: number; projects: number; videosInManifest: number; problems: number }
  archives: Array<{ name: string; files: number; bytes: number }>
  files: ManifestFile[]
  problems: ManifestProblem[]
}

export interface UsageReport {
  batchId: string
  mode: string
  generatedAt: string
  rows: number
  invalidRows: number
  duplicateRowsSkipped: number
  rendersAttempted: number
  rendersCompleted: number
  rendersFailed: number
  cancelled: number
  stillQueued: number
  interruptedAndRequeued: number
  totalRenderMs: number
  /** Provider calls made on this batch's behalf. Free mode must be 0. */
  paidGenerationRequests: number
  paidGenerationCostUsd: number
  freeModeViolation: boolean
  note: string
}

// ZIP entry names are UTF-8 (flag 0x0800) and never go through `a.download`, so letters of any script stay (Arabic, CJK); accents are folded as before.
// ASCII input gives the same name as before. (Names handed to `a.download` are ASCII: `namePrefix` below goes through `asciiFileStem`.)
const slug = (s: string) => s.normalize('NFKD').replace(/\p{M}+/gu, '').replace(/[^\p{L}\p{N}\s_-]/gu, '').trim().toLowerCase().replace(/[\s_-]+/g, '-').slice(0, 40) || 'video'

export function fileNameFor(item: Pick<BatchItemRecord, 'rowIndex' | 'label' | 'output'>): string {
  const ext = item.output?.extension || 'mp4'
  return `row-${String(item.rowIndex + 1).padStart(3, '0')}-${slug(item.label)}.${ext}`
}

function brandOf(batch: BatchRecord, rowIndex: number): Partial<Record<FieldTarget, string>> {
  const row = batch.rows[rowIndex]
  const out: Partial<Record<FieldTarget, string>> = {}
  if (!row) return out
  for (const [col, target] of Object.entries(batch.fieldMap)) {
    if (target && BRAND_TARGETS.includes(target)) { const v = readCell(row[col]); if (v) out[target] = v }
  }
  return out
}

function creditsOf(batch: BatchRecord, item: BatchItemRecord): string[] {
  const out = [...item.credits]
  const row = batch.rows[item.rowIndex]
  if (row) for (const [col, v] of Object.entries(row)) if (CREDIT_COLUMN.test(col)) { const t = readCell(v); if (t && !out.includes(t)) out.push(t) }
  return out
}

const csvCell = (v: unknown) => { const s = neutralizeFormula(String(v ?? '')); return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s }

export function errorReportCsv(problems: ManifestProblem[]): string {
  const head = ['row', 'project_id', 'business', 'status', 'attempts', 'error']
  return [head.join(','), ...problems.map((p) => [p.row, p.projectId ?? '', p.label, p.status, p.attempts, p.error].map(csvCell).join(','))].join('\r\n') + '\r\n'
}

export function problemsOf(batch: BatchRecord): ManifestProblem[] {
  const problems: ManifestProblem[] = []
  for (const p of batch.projects) {
    if (p.duplicateOf) problems.push({ row: p.rowIndex + 1, projectId: p.id, label: p.label, status: 'duplicate-skipped', attempts: 0, error: `Same business as ${p.duplicateOf}; not rendered twice.` })
    else if (!p.ready) problems.push({ row: p.rowIndex + 1, projectId: p.id, label: p.label, status: 'invalid-row', attempts: 0, error: p.issues.join(' ') || 'Row is not valid.' })
  }
  for (const it of batch.items) {
    if (it.status === 'done' && it.output) continue
    const error = it.status === 'failed' ? (it.error ?? 'Render failed.') : it.status === 'cancelled' ? 'Cancelled before it rendered.' : it.status === 'done' ? 'Marked done but the saved video is missing.' : it.status === 'rendering' ? 'Was rendering when the page stopped; not finished.' : 'Not rendered yet.'
    problems.push({ row: it.rowIndex + 1, projectId: it.id, label: it.label, status: it.status === 'done' ? 'output-missing' : it.status, attempts: it.attempts, error })
  }
  return problems.sort((a, b) => a.row - b.row)
}

export function buildUsageReport(batch: BatchRecord, opts: { paidGenerationRequests?: number; paidGenerationCostUsd?: number; generatedAt: string }): UsageReport {
  const items = batch.items
  // The ledger's own numbers travel with the batch (Hybrid / Full); a caller may still pass its own.
  const paid = opts.paidGenerationRequests ?? batch.generation?.providerCalls ?? 0
  const completed = items.filter((i) => i.status === 'done' && i.output).length
  return {
    batchId: batch.batchId, mode: batch.mode, generatedAt: opts.generatedAt,
    rows: batch.rows.length,
    invalidRows: batch.projects.filter((p) => !p.ready && !p.duplicateOf).length,
    duplicateRowsSkipped: batch.projects.filter((p) => p.duplicateOf).length,
    rendersAttempted: items.reduce((n, i) => n + i.attempts, 0),
    rendersCompleted: completed,
    rendersFailed: items.filter((i) => i.status === 'failed').length,
    cancelled: items.filter((i) => i.status === 'cancelled').length,
    stillQueued: items.filter((i) => i.status === 'queued' || i.status === 'rendering').length,
    interruptedAndRequeued: items.reduce((n, i) => n + i.interruptions, 0),
    totalRenderMs: items.reduce((n, i) => n + (i.status === 'done' ? (i.renderMs ?? 0) : 0), 0),
    paidGenerationRequests: batch.mode === 'free' ? 0 : paid,
    paidGenerationCostUsd: batch.mode === 'free' ? 0 : (opts.paidGenerationCostUsd ?? batch.generation?.estimatedSpendUsd ?? 0),
    freeModeViolation: batch.mode === 'free' && paid > 0,
    note: batch.mode === 'free' ? 'Free Personalization mode: no paid generation was requested.' : 'Paid generation counts come from the approved generation ledger.',
  }
}

// ---- Putting it together --------------------------------------------------------------------------------------------

export interface BatchArchive { name: string; blob: Blob; files: string[]; bytes: number; sha256: string }

export interface BatchExport {
  archives: BatchArchive[]
  manifest: BatchManifest
  errorReport: string
  usage: UsageReport
  /** Completed items whose saved file could not be read when exporting (excluded from the manifest and reported). */
  unreadable: string[]
  oversize: string[]
}

export interface ExportOptions {
  /** Maximum size of one archive in bytes. Default 500 MB. */
  capBytes?: number
  generatedAt?: Date
  paidGenerationRequests?: number
  paidGenerationCostUsd?: number
  /** Archive file name prefix (default `batch-<batchId>`). */
  namePrefix?: string
}

const json = (v: unknown) => JSON.stringify(v, null, 2) + '\n'

export async function exportBatch(store: BatchStore, batch: BatchRecord, opts: ExportOptions = {}): Promise<BatchExport> {
  const generatedAt = opts.generatedAt ?? new Date()
  const capBytes = opts.capBytes ?? 500 * 1024 * 1024
  // the archive name is what `a.download` receives: ASCII only (Chromium saves a non-ASCII download name as "download")
  const rawPrefix = opts.namePrefix ?? `batch-${slug(batch.batchId)}`
  const prefix = hasNonAscii(rawPrefix) ? asciiFileStem(rawPrefix, { fallback: 'batch' }) : rawPrefix
  const unreadable: string[] = []

  // Read every completed file, verify it against the saved hash, and give it its archive name.
  const ready: Array<{ item: BatchItemRecord; file: string; blob: Blob; sha256: string }> = []
  const usedNames = new Set<string>()
  for (const item of batch.items) {
    if (item.status !== 'done' || !item.output) continue
    const blob = await store.getOutput(item.output.key)
    if (!blob) { unreadable.push(item.id); continue }
    const sha256 = await sha256Hex(blob)
    if (sha256 !== item.output.sha256) { unreadable.push(item.id); continue }
    let file = fileNameFor(item)
    for (let n = 2; usedNames.has(file); n++) file = fileNameFor(item).replace(/(\.\w+)$/, `-${n}$1`)
    usedNames.add(file)
    ready.push({ item, file, blob, sha256 })
  }

  // Treat unreadable files as problems, not as videos.
  const effective: BatchRecord = { ...batch, items: batch.items.map((i) => unreadable.includes(i.id) ? { ...i, status: 'done', output: null } : i) }
  const problems = problemsOf(effective)
  const usage = buildUsageReport(effective, { paidGenerationRequests: opts.paidGenerationRequests, paidGenerationCostUsd: opts.paidGenerationCostUsd, generatedAt: generatedAt.toISOString() })
  const errorReport = errorReportCsv(problems)

  const reserved = 64 * 1024 + ready.length * 1200 // room for manifest + reports in each archive
  const plan = planArchives(ready.map((r) => ({ name: r.file, bytes: r.blob.size })), capBytes, reserved)
  const partNames = plan.parts.map((_, i) => plan.parts.length === 1 ? `${prefix}.zip` : `${prefix}-part${String(i + 1).padStart(2, '0')}-of-${String(plan.parts.length).padStart(2, '0')}.zip`)
  const archiveOf = new Map<string, string>()
  plan.parts.forEach((part, i) => part.forEach((f) => archiveOf.set(f.name, partNames[i])))

  const files: ManifestFile[] = ready.map(({ item, file, sha256 }) => ({
    row: item.rowIndex + 1, projectId: item.id, fingerprint: item.fingerprint, file, archive: archiveOf.get(file) ?? '', bytes: item.output!.bytes, sha256,
    mimeType: item.output!.mimeType, durationSec: item.output!.durationSec, nominalDurationSec: batch.durationSec, width: item.output!.width, height: item.output!.height,
    aspect: batch.aspect, brand: brandOf(batch, item.rowIndex), credits: creditsOf(batch, item), attempts: item.attempts, renderMs: item.renderMs,
  }))
  const archivesMeta = plan.parts.map((part, i) => ({ name: partNames[i], files: part.length, bytes: part.reduce((n, f) => n + f.bytes, 0) }))
  const manifest: BatchManifest = {
    manifestVersion: 1, batchId: batch.batchId, masterId: batch.masterId, mode: batch.mode, generatedAt: generatedAt.toISOString(), aspect: batch.aspect,
    counts: { rows: batch.rows.length, projects: batch.projects.length, videosInManifest: files.length, problems: problems.length },
    archives: archivesMeta, files, problems,
  }

  const archives: BatchArchive[] = []
  for (let i = 0; i < plan.parts.length; i++) {
    const names = new Set(plan.parts[i].map((f) => f.name))
    const entries: ZipEntry[] = [
      ...ready.filter((r) => names.has(r.file)).map((r) => ({ name: r.file, data: r.blob })),
      { name: 'manifest.json', data: json(manifest) },
      { name: 'error-report.csv', data: errorReport },
      { name: 'usage-report.json', data: json(usage) },
    ]
    const { blob } = await createZip(entries, { now: generatedAt })
    archives.push({ name: partNames[i], blob, files: [...names], bytes: blob.size, sha256: await sha256Hex(blob) })
  }
  return { archives, manifest, errorReport, usage, unreadable, oversize: plan.oversize }
}
