#!/usr/bin/env node
/**
 * PM-18 verification of what the dialog run produced, entirely outside the browser:
 *   - every ZIP: `unzip -t`, extraction, manifest.json / error-report.csv / usage-report.json present and identical across archives
 *   - sha256 of each extracted MP4 vs the manifest; sizes; 100 distinct hashes; equality with the files fetched from the dialog's links,
 *     with the local sink's log and with the hash IndexedDB recorded
 *   - ffprobe of ALL files (H.264 + AAC, duration) and a FULL decode (`ffmpeg -xerror -f null`) of ALL files
 *   - per-render timing, memory summary, scenario evidence; contact sheets (frames at fixed times) for looking at
 *   - a programmatic colour cross-check (each row's own primary colour must be the best match in its own end-card frame)
 * usage: node pm18-verify.mjs --out /tmp/pm18-remix/out --evidence docs/postmill/evidence/pm18-remix --assets /tmp/pm18-remix/assets
 */
import { execFileSync, spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d }
const out = arg('out', '/tmp/pm18-remix/out'), evidence = arg('evidence', '/tmp/pm18-remix/evidence'), assets = arg('assets', '/tmp/pm18-remix/assets')
const d = JSON.parse(readFileSync(join(out, 'driver-report.json'), 'utf8'))
const sinkLog = JSON.parse(readFileSync(join(out, 'sink-log.json'), 'utf8'))
const sha = (b) => createHash('sha256').update(b).digest('hex')
const frames = join(out, 'frames'); mkdirSync(frames, { recursive: true }); mkdirSync(evidence, { recursive: true })
const csvRows = readFileSync(join(assets, 'businesses.csv'), 'utf8').trimEnd().split('\n').slice(1).map((l) => { const c = []; let cur = '', q = false; for (const ch of l) { if (ch === '"') q = !q; else if (ch === ',' && !q) { c.push(cur); cur = '' } else cur += ch } c.push(cur); return { name: c[0], primary: c[3], accent: c[4], headline: c[5], offer: c[6], cta: c[7] } })

// ---- ZIPs ----
const zips = []
for (const [i, a] of d.zip.archives.entries()) {
  const path = join(out, 'zip', a.name)
  const t = spawnSync('unzip', ['-t', path], { encoding: 'utf8' })
  const ex = join(out, 'zip', `x-${i}`); mkdirSync(ex, { recursive: true }); spawnSync('unzip', ['-o', '-q', path, '-d', ex])
  zips.push({ name: a.name, bytes: readFileSync(path).length, sha256File: sha(readFileSync(path)), sha256Browser: a.sha256, filesListedByExport: a.files, unzipTExit: t.status, unzipTLast: t.stdout.trim().split('\n').pop(), dir: ex,
    hasManifest: existsSync(join(ex, 'manifest.json')), hasErrorReport: existsSync(join(ex, 'error-report.csv')), hasUsageReport: existsSync(join(ex, 'usage-report.json')) })
}
const manifestOut = readFileSync(join(out, 'manifest.json'), 'utf8')
for (const z of zips) { z.manifestIdenticalToExport = readFileSync(join(z.dir, 'manifest.json'), 'utf8') === manifestOut; z.usageIdentical = readFileSync(join(z.dir, 'usage-report.json'), 'utf8') === readFileSync(join(out, 'usage-report.json'), 'utf8'); z.errorReportIdentical = readFileSync(join(z.dir, 'error-report.csv'), 'utf8') === readFileSync(join(out, 'error-report.csv'), 'utf8') }
const manifest = JSON.parse(manifestOut)

// ---- every file ----
const items = d.batch.items, storeVerify = new Map(d.batch.storeVerify.map((s) => [s.row, s]))
const openByName = new Map(d.openLinkFiles.map((f) => [f.name, f]))
const files = []
for (const f of manifest.files.slice().sort((a, b) => a.row - b.row)) {
  const z = zips.find((x) => x.name === f.archive); const path = join(z.dir, f.file)
  const bytes = readFileSync(path); const h = sha(bytes)
  const probe = JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-show_streams', '-show_format', '-of', 'json', path], { encoding: 'utf8' }))
  const v = probe.streams.find((s) => s.codec_type === 'video'), a = probe.streams.find((s) => s.codec_type === 'audio')
  const dec = spawnSync('ffmpeg', ['-v', 'error', '-xerror', '-i', path, '-f', 'null', '-'], { encoding: 'utf8' })
  const item = items.find((i) => i.row === f.row)
  const sinkName = d.links.open.map((u) => u.split('/').pop()).find((n) => new RegExp(`-row0*${f.row}-16x9\\.mp4$`).test(n))
  const open = openByName.get(sinkName)
  const sink = sinkLog.filter((s) => s.name === sinkName).at(-1)
  files.push({
    row: f.row, label: item?.label, archive: f.archive, file: f.file, bytes: bytes.length, sha256: h,
    manifestSha256Match: h === f.sha256, manifestSizeMatch: bytes.length === f.bytes,
    video: v && { codec: v.codec_name, profile: v.profile, width: v.width, height: v.height, fps: v.r_frame_rate, pixFmt: v.pix_fmt },
    audio: a && { codec: a.codec_name, sampleRate: Number(a.sample_rate), channels: a.channels },
    durationSec: Number(probe.format.duration), manifestDurationSec: f.durationSec,
    fullDecodeExit: dec.status, fullDecodeStderr: dec.stderr.trim(),
    equalsOpenLinkFile: open?.sha256 === h, equalsSinkSha: sink?.sha256 === h, equalsIndexedDbSha: storeVerify.get(f.row)?.sha256 === h && storeVerify.get(f.row)?.ok === true,
    attempts: item?.attempts, interruptions: item?.interruptions, renderMs: item?.renderMs,
  })
  if (f.row % 10 === 0) console.log('verified through row', f.row)
}
const playable = files.filter((f) => f.video?.codec === 'h264' && f.audio?.codec === 'aac' && f.durationSec > 4 && f.fullDecodeExit === 0 && f.fullDecodeStderr === '')

// ---- timing ----
const pct = (arr, p) => { const s = arr.slice().sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.ceil(p * s.length) - 1)] }
const okMs = d.finalMetrics.filter((m) => m.ok && !m.injected).map((m) => m.ms)
const timing = { successfulRenders: okMs.length, minMs: Math.min(...okMs), medianMs: pct(okMs, 0.5), p90Ms: pct(okMs, 0.9), maxMs: Math.max(...okMs), meanMs: Math.round(okMs.reduce((n, x) => n + x, 0) / okMs.length), first10MeanMs: Math.round(okMs.slice(0, 10).reduce((n, x) => n + x, 0) / 10), last10MeanMs: Math.round(okMs.slice(-10).reduce((n, x) => n + x, 0) / 10),
  allMetricEntries: d.finalMetrics.length, notOkEntries: d.finalMetrics.filter((m) => !m.ok).map((m) => ({ label: m.label, attempt: m.attempt, injected: m.injected, ms: m.ms })) }
const perLabelOk = {}; for (const m of d.finalMetrics) if (m.ok && !m.injected) perLabelOk[m.label] = (perLabelOk[m.label] ?? 0) + 1
const rerendered = Object.entries(perLabelOk).filter(([, n]) => n !== 1)

// ---- memory summary ----
const S = d.samples.filter((s) => s.rssMB)
const slope = (xs, ys) => { const n = xs.length, mx = xs.reduce((a, b) => a + b, 0) / n, my = ys.reduce((a, b) => a + b, 0) / n; let num = 0, den = 0; for (let i = 0; i < n; i++) { num += (xs[i] - mx) * (ys[i] - my); den += (xs[i] - mx) ** 2 } return den ? num / den : 0 }
const half = S.slice(Math.floor(S.length / 2))
const memory = {
  samples: S.length, intervalS: S.length > 1 ? S[1].t - S[0].t : null,
  rssMB: { first: S[0]?.rssMB, peak: Math.max(...S.map((s) => s.rssMB)), last: S.at(-1)?.rssMB, slopeMBperMin_wholeRun: +(slope(S.map((s) => s.t / 60), S.map((s) => s.rssMB))).toFixed(2), slopeMBperMin_secondHalf: +(slope(half.map((s) => s.t / 60), half.map((s) => s.rssMB))).toFixed(2) },
  pssMB: { first: S[0]?.pssMB, peak: Math.max(...S.map((s) => s.pssMB)), last: S.at(-1)?.pssMB, slopeMBperMin_wholeRun: +(slope(S.map((s) => s.t / 60), S.map((s) => s.pssMB))).toFixed(2), slopeMBperMin_secondHalf: +(slope(half.map((s) => s.t / 60), half.map((s) => s.pssMB))).toFixed(2) },
  hostHeapMB: { first: S[0]?.hostHeapMB, peak: Math.max(...S.map((s) => s.hostHeapMB ?? 0)), last: S.at(-1)?.hostHeapMB, slopeMBperMin_secondHalf: +(slope(half.map((s) => s.t / 60), half.map((s) => s.hostHeapMB ?? 0))).toFixed(2) },
  idbMB: { first: S[0]?.idbMB, last: S.at(-1)?.idbMB }, quotaMB: S.at(-1)?.quotaMB,
}

// ---- frames and contact sheets ----
const times = [0.6, 2.2, 3.6, 4.7]
for (const f of files) for (const t of times) execFileSync('ffmpeg', ['-v', 'error', '-y', '-ss', String(t), '-i', join(zips.find((x) => x.name === f.archive).dir, f.file), '-frames:v', '1', '-vf', 'scale=640:360', join(frames, `row${String(f.row).padStart(3, '0')}-t${t}.png`)])
const edited = d.edited, editedPath = join(out, 'sink', edited.name)
for (const t of times) execFileSync('ffmpeg', ['-v', 'error', '-y', '-ss', String(t), '-i', editedPath, '-frames:v', '1', '-vf', 'scale=640:360', join(frames, `edited${String(edited.row).padStart(3, '0')}-t${t}.png`)])
const rows20 = Array.from({ length: 20 }, (_, i) => 1 + i * 5)
const rnd = (() => { let x = 18; const r = () => (x = (x * 1103515245 + 12345) % 2147483648) / 2147483648; return 2 + Math.floor(r() * 98) })()
const picks = { first: 1, last: files.length, random: rnd }
const colour = (() => {
  // Hue of the product block (a patch of its primary-colour part, left edge) in each row's 2.2 s frame vs the hue of ALL 100 CSV primary colours.
  // The block is darkened by the gradient overlay, so hue (not RGB distance) is compared.
  const py = `
import sys, json, colorsys
from PIL import Image
frames = sys.argv[1]; rows = json.loads(sys.argv[2]); n = int(sys.argv[3])
def rgb(h): h = h.lstrip('#'); return tuple(int(h[i:i+2], 16) / 255 for i in (0, 2, 4))
def hue(c): return colorsys.rgb_to_hsv(*c)[0] * 360
def hd(a, b): d = abs(a - b) % 360; return min(d, 360 - d)
prim = [hue(rgb(r['primary'])) for r in rows]
res = []
for i in range(n):
    im = Image.open(f'{frames}/row{i+1:03d}-t2.2.png').convert('RGB'); W, H = im.size
    p = im.crop((int(0.60 * W), int(0.33 * H), int(0.64 * W), int(0.42 * H))).resize((1, 1), Image.BOX).getpixel((0, 0))
    h = hue(tuple(v / 255 for v in p)); d = [hd(h, x) for x in prim]; own = d[i]
    res.append({'row': i + 1, 'ownHueErrorDeg': round(own, 2), 'ownRank': sorted(d).index(own) + 1})
print(json.dumps(res))
`
  return JSON.parse(execFileSync('python3', ['-W', 'ignore', '-I', '-c', py, frames, JSON.stringify(csvRows), String(files.length)], { encoding: 'utf8' }))
})()
const sheetPy = `
import sys, json
from PIL import Image, ImageDraw, ImageFont
frames, evidence, spec = sys.argv[1], sys.argv[2], json.loads(sys.argv[3])
def font(n):
    try: return ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf', n)
    except Exception: return ImageFont.load_default()
names = {r['row']: r['name'] for r in spec['names']}
def one(row, t, w, h, prefix='row'):
    p = f'{frames}/{prefix}{row:03d}-t{t}.png'
    return Image.open(p).convert('RGB').resize((w, h))
# 20 frames, one per video, 5 x 4 (frame at 2.2 s)
w, h = 384, 216
rows = spec['rows20']
img = Image.new('RGB', (5 * w, 4 * (h + 22)), (20, 20, 20)); d = ImageDraw.Draw(img)
for i, r in enumerate(rows):
    x, y = (i % 5) * w, (i // 5) * (h + 22)
    d.text((x + 4, y + 3), f'row {r} - {names[r]}', fill=(255, 255, 255), font=font(13))
    img.paste(one(r, '2.2', w, h), (x, y + 22))
img.save(f'{evidence}/contact-sheet-20-of-100.jpg', quality=88)
# the same 20 videos at the end card (4.7 s)
img = Image.new('RGB', (5 * w, 4 * (h + 22)), (20, 20, 20)); d = ImageDraw.Draw(img)
for i, r in enumerate(rows):
    x, y = (i % 5) * w, (i // 5) * (h + 22)
    d.text((x + 4, y + 3), f'row {r} - {names[r]} (end card)', fill=(255, 255, 255), font=font(13))
    img.paste(one(r, '4.7', w, h), (x, y + 22))
img.save(f'{evidence}/contact-sheet-20-of-100-end-cards.jpg', quality=88)
# first / last / random row, four frames each
times = spec['times']; picks = spec['picks']; w2, h2 = 480, 270
img = Image.new('RGB', (len(times) * w2, 3 * (h2 + 22)), (20, 20, 20)); d = ImageDraw.Draw(img)
for ri, (k, r) in enumerate(picks.items()):
    d.text((4, ri * (h2 + 22) + 3), f'{k} row {r} - {names[r]}', fill=(255, 255, 255), font=font(14))
    for ci, t in enumerate(times): img.paste(one(r, str(t), w2, h2), (ci * w2, ri * (h2 + 22) + 22))
img.save(f'{evidence}/contact-sheet-first-last-random.jpg', quality=88)
# all 100, one frame each, small
w3, h3 = 192, 108; n = spec['n']
img = Image.new('RGB', (10 * w3, 10 * (h3 + 14)), (20, 20, 20)); d = ImageDraw.Draw(img)
for i in range(n):
    x, y = (i % 10) * w3, (i // 10) * (h3 + 14)
    d.text((x + 2, y + 1), f'{i+1} {names[i+1][:24]}', fill=(255, 255, 255), font=font(9))
    img.paste(one(i + 1, '2.2', w3, h3), (x, y + 14))
img.save(f'{evidence}/contact-sheet-all-100.jpg', quality=85)
# edited vs original
er = spec['editedRow']; w4, h4 = 384, 216
img = Image.new('RGB', (len(times) * w4, 2 * (h4 + 22)), (20, 20, 20)); d = ImageDraw.Draw(img)
for ri, (title, prefix) in enumerate([(f'row {er} as rendered by the dialog batch', 'row'), (f'row {er} re-rendered after editing its text', 'edited')]):
    d.text((4, ri * (h4 + 22) + 3), title, fill=(255, 255, 255), font=font(13))
    for ci, t in enumerate(times): img.paste(one(er, str(t), w4, h4, prefix), (ci * w4, ri * (h4 + 22) + 22))
img.save(f'{evidence}/contact-sheet-edited-vs-original.jpg', quality=88)
`
execFileSync('python3', ['-I', '-c', sheetPy, frames, evidence, JSON.stringify({ names: csvRows.map((r, i) => ({ row: i + 1, name: r.name })), rows20, picks, times, n: files.length, editedRow: edited.row })])

const counts = {
  csvRows: csvRows.length,
  projects: d.steps['editable-check']?.ready, projectsDistinctIds: d.steps['editable-check']?.distinctIds, projectsRoundTripOk: d.steps['editable-check']?.roundTripOk,
  completedMp4InStore: d.batch.items.filter((i) => i.status === 'done' && i.hasOutput).length,
  mp4InManifest: manifest.files.length, mp4Extracted: files.length, playable: playable.length,
  distinctSha256: new Set(files.map((f) => f.sha256)).size, totalBytes: files.reduce((n, f) => n + f.bytes, 0),
  failedInStore: d.batch.items.filter((i) => i.status === 'failed').length, cancelledInStore: d.batch.items.filter((i) => i.status === 'cancelled').length,
}
const result = {
  generatedAt: new Date().toISOString(), batchId: d.batch.batchId, counts,
  checks: {
    everyZipUnzipTPass: zips.every((z) => z.unzipTExit === 0 && /No errors detected/.test(z.unzipT ?? z.unzipTLast)),
    everyZipHasManifestAndReports: zips.every((z) => z.hasManifest && z.hasErrorReport && z.hasUsageReport),
    everyZipCarriesIdenticalManifestAndReports: zips.every((z) => z.manifestIdenticalToExport && z.usageIdentical && z.errorReportIdentical),
    sha256OfEveryExtractedMp4EqualsManifest: files.every((f) => f.manifestSha256Match), sizeEqualsManifest: files.every((f) => f.manifestSizeMatch),
    manifestDurationWithin50msOfFfprobe: files.every((f) => f.manifestDurationSec != null && Math.abs(f.manifestDurationSec - f.durationSec) < 0.05),
    equalsFileFetchedFromDialogLink: files.every((f) => f.equalsOpenLinkFile), equalsSinkSha: files.every((f) => f.equalsSinkSha), equalsIndexedDbSha: files.every((f) => f.equalsIndexedDbSha),
    allDecodeClean: files.every((f) => f.fullDecodeExit === 0 && f.fullDecodeStderr === ''),
    noRowRenderedSuccessfullyMoreThanOnce: rerendered.length === 0, everyRowRenderedSuccessfullyExactlyOnce: Object.keys(perLabelOk).length === files.length && rerendered.length === 0,
  },
  timing, memory, zips: zips.map(({ dir, ...z }) => z), usage: d.zip.usage, manifestCounts: manifest.counts, manifestProblems: manifest.problems, errorReportCsv: d.zip.errorReport, unreadable: d.zip.unreadable,
  rerenderedLabels: rerendered, colourCheck: { of: colour.length, maxOwnHueErrorDeg: Math.max(...colour.map((c) => c.ownHueErrorDeg)), ownColourIsSingleNearestOf100: colour.filter((c) => c.ownRank === 1).length, ownColourWithinTop3: colour.filter((c) => c.ownRank <= 3).length, notNearest: colour.filter((c) => c.ownRank > 1) },
  picks, editedReRender: { ...edited, sha256: sha(readFileSync(editedPath)), probe: JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'stream=codec_name,width,height:format=duration', '-of', 'json', editedPath], { encoding: 'utf8' })) },
  scenarios: d.scenarios, paid: { networkLevelRequests: d.networkPaidCount, totalRequests: d.networkRequestCount, pageFetchBoundaryCountSinceLastLoad: d.steps['paid-requests']?.pageFetchBoundary },
  files,
}
writeFileSync(join(out, 'verify-report.json'), JSON.stringify(result, null, 2))
// the committed copy: no extracted paths; samples and timeline included for the numbers in the README
writeFileSync(join(evidence, 'pm18-report.json'), JSON.stringify({ ...result, memorySamples: d.samples, timeline: d.timeline, openLinks: d.links.open.length, downloadLinks: d.links.download.length, steps: d.steps, hosts: d.hosts, consoleErrors: d.consoleErrors }, null, 2))
for (const n of ['manifest.json', 'usage-report.json', 'error-report.csv']) copyFileSync(join(out, n), join(evidence, n))
console.log(JSON.stringify({ counts, checks: result.checks, timing: { ...timing, notOkEntries: undefined }, memory, colour: result.colourCheck, picks }, null, 1))
