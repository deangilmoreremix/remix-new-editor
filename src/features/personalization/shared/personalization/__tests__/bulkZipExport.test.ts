import { describe, it, expect } from 'vitest'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createHash } from 'node:crypto'
import { buildFactoryProjects, inferFieldMap } from '../bulkVideoFactory'
import { createBatchRecord, createMemoryBatchStore, outputKey, readBlobBytes, sha256Hex, type BatchRecord } from '../bulkBatchStore'
import { buildUsageReport, createZip, describeMp4, crc32, errorReportCsv, exportBatch, fileNameFor, planArchives, problemsOf } from '../bulkZipExport'
import type { PreviewInputProps } from '../preview/types'

const master = { brand: { businessName: '', headline: '', offer: '', cta: '', phone: '', website: '', logoUrl: null, productUrl: null, serviceUrl: null }, settings: { layers: [], brandColors: {} }, videoUrl: 'https://cdn.example.com/m.mp4', isImageSource: false, audioUrl: null, posterUrl: null } as unknown as PreviewInputProps
const map = inferFieldMap(['business_name', 'headline', 'offer', 'phone', 'primary_color', 'photo_credit'])

async function seed(n: number, doneIdx: number[], sizeOf = (i: number) => 100 + i, mode: 'free' | 'hybrid' = 'free') {
  const rows = Array.from({ length: n }, (_, i) => ({ business_name: `Biz ${i} & Co`, headline: `H ${i}`, offer: i === 1 ? '=SUM(1,2)' : `Offer ${i}`, phone: '(555) 010-0101', primary_color: '#112233', photo_credit: i === 0 ? 'Photo by A. Jones, CC BY 4.0' : '' }))
  const built = buildFactoryProjects('m1', master, rows, map)
  const { batch } = createBatchRecord({ batchId: 'batch 1', masterId: 'm1', mode, aspect: '16:9', durationSec: 5, fieldMap: map, rows, projects: built.projects, now: 1 })
  const store = createMemoryBatchStore()
  const items: BatchRecord['items'] = []
  for (const it of batch.items) {
    if (!doneIdx.includes(it.rowIndex)) { items.push(it.rowIndex === 2 ? { ...it, status: 'failed' as const, error: 'Injected, "quoted" failure', attempts: 2 } : it); continue }
    const bytes = new Uint8Array(sizeOf(it.rowIndex)).fill(it.rowIndex + 1)
    const blob = new Blob([bytes], { type: 'video/mp4' })
    await store.putOutput(outputKey(batch.batchId, it.id), blob)
    items.push({ ...it, status: 'done' as const, attempts: 1, renderMs: 7000 + it.rowIndex, output: { key: outputKey(batch.batchId, it.id), mimeType: 'video/mp4', extension: 'mp4', bytes: blob.size, sha256: await sha256Hex(blob), durationSec: 5.013, width: 1920, height: 1080 } })
  }
  const done: BatchRecord = { ...batch, items }
  return { store, batch: done }
}

interface Parsed { name: string; size: number; crc: number; data: Uint8Array }
async function parseZip(blob: Blob): Promise<Parsed[]> {
  const b = await readBlobBytes(blob); const v = new DataView(b.buffer, b.byteOffset, b.byteLength)
  let eocd = b.length - 22; while (v.getUint32(eocd, true) !== 0x06054b50) eocd--
  const count = v.getUint16(eocd + 10, true); let p = v.getUint32(eocd + 16, true)
  const out: Parsed[] = []
  for (let i = 0; i < count; i++) {
    expect(v.getUint32(p, true)).toBe(0x02014b50)
    const crc = v.getUint32(p + 16, true), size = v.getUint32(p + 24, true), nl = v.getUint16(p + 28, true), el = v.getUint16(p + 30, true), cl = v.getUint16(p + 32, true), off = v.getUint32(p + 42, true)
    const name = new TextDecoder().decode(b.subarray(p + 46, p + 46 + nl))
    const lnl = v.getUint16(off + 26, true), lel = v.getUint16(off + 28, true)
    out.push({ name, size, crc, data: b.subarray(off + 30 + lnl + lel, off + 30 + lnl + lel + size) })
    p += 46 + nl + el + cl
  }
  return out
}

describe('zip writer', () => {
  it('crc32 matches the standard check value', () => { expect(crc32(new TextEncoder().encode('123456789'))).toBe(0xcbf43926) })
  it('round-trips entries with correct CRCs and rejects duplicate names', async () => {
    const { blob } = await createZip([{ name: 'a.txt', data: 'hello' }, { name: 'dir/ü.bin', data: new Uint8Array([1, 2, 3]) }, { name: 'b.mp4', data: new Blob(['xyz']) }])
    const parsed = await parseZip(blob)
    expect(parsed.map((p) => p.name)).toEqual(['a.txt', 'dir/ü.bin', 'b.mp4'])
    for (const p of parsed) expect(crc32(p.data)).toBe(p.crc)
    expect(new TextDecoder().decode(parsed[0].data)).toBe('hello')
    await expect(createZip([{ name: 'x', data: '1' }, { name: 'x', data: '2' }])).rejects.toThrow(/Duplicate/)
  })
  it('is accepted by unzip -t when unzip is installed', async () => {
    let has = true; try { execFileSync('unzip', ['-v'], { stdio: 'ignore' }) } catch { has = false }
    if (!has) return
    const dir = mkdtempSync(join(tmpdir(), 'zip-')); const { blob } = await createZip([{ name: 'a.txt', data: 'hello' }, { name: 'b.bin', data: new Uint8Array(70000).fill(7) }])
    writeFileSync(join(dir, 't.zip'), await readBlobBytes(blob))
    expect(execFileSync('unzip', ['-t', join(dir, 't.zip')]).toString()).toMatch(/No errors detected/)
    rmSync(dir, { recursive: true })
  })
})

describe('size-cap splitting', () => {
  it('keeps every part under the cap, keeps order, and reports a single oversize file', () => {
    const files = Array.from({ length: 10 }, (_, i) => ({ name: `f${i}.mp4`, bytes: 400 }))
    const { parts, oversize } = planArchives(files, 1500, 100)
    expect(parts.flat().map((f) => f.name)).toEqual(files.map((f) => f.name))
    expect(parts.length).toBeGreaterThan(1)
    for (const p of parts) expect(p.reduce((n, f) => n + f.bytes, 0)).toBeLessThanOrEqual(1500)
    expect(oversize).toEqual([])
    expect(planArchives([{ name: 'big.mp4', bytes: 9000 }], 1500).oversize).toEqual(['big.mp4'])
  })
})

describe('exportBatch', () => {
  it('writes manifest, error report and usage report; hashes match the files; partial batch is honest', async () => {
    const { store, batch } = await seed(5, [0, 1, 3])
    const out = await exportBatch(store, batch, { generatedAt: new Date('2026-01-02T03:04:05Z') })
    expect(out.archives).toHaveLength(1)
    expect(out.manifest.counts).toMatchObject({ rows: 5, videosInManifest: 3, problems: 2 })
    const parsed = await parseZip(out.archives[0].blob)
    const names = parsed.map((p) => p.name)
    expect(names).toEqual(expect.arrayContaining(['manifest.json', 'error-report.csv', 'usage-report.json']))
    const manifest = JSON.parse(new TextDecoder().decode(parsed.find((p) => p.name === 'manifest.json')!.data))
    for (const f of manifest.files) {
      const entry = parsed.find((p) => p.name === f.file)!
      expect(createHash('sha256').update(entry.data).digest('hex')).toBe(f.sha256)
      expect(f.bytes).toBe(entry.size)
      expect(f).toMatchObject({ aspect: '16:9', durationSec: 5.013, archive: out.archives[0].name })
    }
    expect(manifest.files[0].brand).toMatchObject({ businessName: 'Biz 0 & Co', headline: 'H 0', phone: '(555) 010-0101', primaryColor: '#112233' })
    expect(manifest.files[0].credits).toEqual(['Photo by A. Jones, CC BY 4.0'])
    expect(manifest.files[1].credits).toEqual([])
    expect(manifest.problems.map((p: { row: number; status: string }) => [p.row, p.status])).toEqual([[3, 'failed'], [5, 'queued']])
  })
  it('error report CSV is quoted and formula-safe', async () => {
    const { batch } = await seed(3, [0])
    const csv = errorReportCsv(problemsOf(batch))
    expect(csv.split('\r\n')[0]).toBe('row,project_id,business,status,attempts,error')
    expect(csv).toContain('"Injected, ""quoted"" failure"')
    expect(errorReportCsv([{ row: 1, projectId: 'p', label: '=HYPERLINK("x")', status: 'failed', attempts: 1, error: '@cmd' }])).toContain("'=HYPERLINK")
  })
  it('usage report: Free mode always reports 0 paid requests and flags a violation if the counter was nonzero', async () => {
    const { batch } = await seed(4, [0, 1, 3])
    const u = buildUsageReport(batch, { generatedAt: 'now' })
    expect(u).toMatchObject({ rendersAttempted: 5, rendersCompleted: 3, rendersFailed: 1, paidGenerationRequests: 0, freeModeViolation: false, mode: 'free' })
    const bad = buildUsageReport(batch, { generatedAt: 'now', paidGenerationRequests: 2 })
    expect(bad).toMatchObject({ paidGenerationRequests: 0, freeModeViolation: true })
    const hybrid = buildUsageReport({ ...batch, mode: 'hybrid' }, { generatedAt: 'now', paidGenerationRequests: 1, paidGenerationCostUsd: 0.5 })
    expect(hybrid).toMatchObject({ paidGenerationRequests: 1, paidGenerationCostUsd: 0.5, freeModeViolation: false })
  })
  it('splits into parts under the cap; every video appears in exactly one part and the manifest says which', async () => {
    const { store, batch } = await seed(8, [0, 1, 2, 3, 4, 5, 6, 7], () => 20_000)
    const out = await exportBatch(store, batch, { capBytes: 70_000 + 64 * 1024 + 8 * 1200 })
    expect(out.archives.length).toBeGreaterThan(1)
    const seen: string[] = []
    for (const a of out.archives) {
      const parsed = await parseZip(a.blob)
      seen.push(...parsed.map((p) => p.name).filter((n) => n.endsWith('.mp4')))
      expect(a.name).toMatch(/-part\d\d-of-\d\d\.zip$/)
    }
    expect(seen.sort()).toEqual(out.manifest.files.map((f) => f.file).sort())
    expect(new Set(out.manifest.files.map((f) => f.archive))).toEqual(new Set(out.archives.map((a) => a.name)))
  })
  it('produces no archive when nothing completed, and excludes a corrupted saved file from the manifest', async () => {
    const empty = await seed(3, [])
    const none = await exportBatch(empty.store, empty.batch)
    expect(none.archives).toHaveLength(0)
    expect(none.manifest.counts).toMatchObject({ videosInManifest: 0, problems: 3 })
    const { store, batch } = await seed(2, [0, 1])
    await store.putOutput(batch.items[1].output!.key, new Blob(['tampered']))
    const out = await exportBatch(store, batch)
    expect(out.unreadable).toEqual([batch.items[1].id])
    expect(out.manifest.files).toHaveLength(1)
    expect(out.manifest.problems[0].status).toBe('output-missing')
  })
  it('file names are stable, row-numbered and unique', () => {
    expect(fileNameFor({ rowIndex: 4, label: 'Café & Bar / Ünï', output: null })).toBe('row-005-cafe-bar-uni.mp4')
    expect(fileNameFor({ rowIndex: 0, label: '???', output: null })).toBe('row-001-video.mp4')
  })
  it('a ZIP entry keeps the letters of a non-Latin name (UTF-8 entry names), so two such names are not both "video"', () => {
    expect(fileNameFor({ rowIndex: 0, label: 'سباكة النور', output: null })).toBe('row-001-سباكة-النور.mp4')
    expect(fileNameFor({ rowIndex: 1, label: '北京烤鸭店', output: null })).toBe('row-002-北京烤鸭店.mp4')
  })
  it('the archive name (what a.download receives) is ASCII even when the prefix is not', async () => {
    const { store, batch } = await seed(1, [0])
    const out = await exportBatch(store, batch, { namePrefix: 'مطعم الأصالة' })
    expect(out.archives[0].name).toMatch(/^[\x20-\x7e]+\.zip$/)
    expect(out.archives[0].name).toMatch(/^batch-[0-9a-z]{6}\.zip$/)
    const plain = await exportBatch(store, batch, { namePrefix: 'Cafe-Bar' })
    expect(plain.archives[0].name).toBe('Cafe-Bar.zip')
  })
})

describe('describeMp4', () => {
  it('reads duration and size from a real MP4 header, same as ffprobe (needs ffmpeg), and returns nulls for non-MP4 bytes', async () => {
    expect(await describeMp4(new Blob(['not an mp4 at all, just text']))).toEqual({ durationSec: null, width: null, height: null })
    let has = true; try { execFileSync('ffmpeg', ['-version'], { stdio: 'ignore' }) } catch { has = false }
    if (!has) return
    const dir = mkdtempSync(join(tmpdir(), 'mp4-'))
    execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'lavfi', '-i', 'testsrc=s=320x180:d=2.5:r=25', '-pix_fmt', 'yuv420p', '-c:v', 'libx264', join(dir, 'a.mp4')])
    const { readFileSync } = await import('node:fs')
    const info = await describeMp4(new Blob([readFileSync(join(dir, 'a.mp4'))]))
    expect(info).toEqual({ durationSec: 2.52, width: 320, height: 180 })
    rmSync(dir, { recursive: true })
  })
})
