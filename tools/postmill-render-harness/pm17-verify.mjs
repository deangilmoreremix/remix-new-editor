#!/usr/bin/env node
/**
 * PM-17 verification of the files the dialog run produced: ffprobe + a full decode of every MP4, sha256 distinctness, comparison with
 * the local sink log and the IndexedDB hashes recorded by the driver, and contact sheets (frames at fixed times) for looking at.
 * usage: node pm17-verify.mjs --out /tmp/pm17-remix/out --evidence docs/postmill/evidence/pm17-remix
 */
import { execFileSync, spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d }
const out = arg('out', '/tmp/pm17-remix/out'), evidence = arg('evidence', '/tmp/pm17-remix/evidence')
const driver = JSON.parse(readFileSync(join(out, 'driver-report.json'), 'utf8'))
const sinkLog = JSON.parse(readFileSync(join(out, 'sink-log.json'), 'utf8'))
const frames = join(out, 'frames'); mkdirSync(frames, { recursive: true })
const sha = (b) => createHash('sha256').update(b).digest('hex')
const A = driver.batchA

const files = []
for (const f of A.files.sort((a, b) => a.name.localeCompare(b.name))) {
  const path = join(out, 'mp4', f.name)
  const bytes = readFileSync(path)
  const probe = JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-show_streams', '-show_format', '-of', 'json', path], { encoding: 'utf8' }))
  const v = probe.streams.find((s) => s.codec_type === 'video'), a = probe.streams.find((s) => s.codec_type === 'audio')
  const dec = spawnSync('ffmpeg', ['-v', 'error', '-xerror', '-i', path, '-f', 'null', '-'], { encoding: 'utf8' })
  const vol = spawnSync('ffmpeg', ['-v', 'info', '-i', path, '-map', '0:a:0', '-af', 'volumedetect', '-f', 'null', '-'], { encoding: 'utf8' }).stderr
  const meanVol = /mean_volume: (-?[\d.]+) dB/.exec(vol)?.[1]
  const row = Number(/row(\d+)-/.exec(f.name)[1])
  const stored = A.storeVerify.find((s) => s.row === row)
  const sink = sinkLog.filter((s) => s.name === f.name).at(-1)
  files.push({
    row, name: f.name, label: A.items.find((i) => i.row === row)?.label, bytes: bytes.length, sha256: sha(bytes),
    video: v && { codec: v.codec_name, profile: v.profile, width: v.width, height: v.height, fps: v.r_frame_rate, pixFmt: v.pix_fmt, frames: Number(v.nb_frames) || null },
    audio: a && { codec: a.codec_name, sampleRate: Number(a.sample_rate), channels: a.channels, meanVolumeDb: meanVol ? Number(meanVol) : null },
    durationSec: Number(probe.format.duration), formatName: probe.format.format_name,
    fullDecodeErrors: dec.status === 0 ? '' : (dec.stderr || 'nonzero exit'), fullDecodeExit: dec.status,
    equalsDownloadedHash: sha(bytes) === f.sha256, equalsSinkHash: sink?.sha256 === sha(bytes), equalsIndexedDbHash: stored?.sha256 === sha(bytes) && stored?.ok === true,
  })
}
const distinct = new Set(files.map((f) => f.sha256)).size
const playable = files.filter((f) => f.video?.codec === 'h264' && f.audio?.codec === 'aac' && f.durationSec > 4 && f.fullDecodeExit === 0 && f.fullDecodeErrors === '').length

// ---- contact sheets (frames at fixed times; looked at by a human, see README) ----
const times = [0.6, 2.2, 3.6, 4.7]
for (const f of files) for (const t of times) execFileSync('ffmpeg', ['-v', 'error', '-y', '-ss', String(t), '-i', join(out, 'mp4', f.name), '-frames:v', '1', '-vf', 'scale=640:360', join(frames, `row${String(f.row).padStart(2, '0')}-t${t}.png`)])
const edited = A.edited ?? driver.edited
const editedPath = join(out, 'sink', edited.name)
for (const t of times) execFileSync('ffmpeg', ['-v', 'error', '-y', '-ss', String(t), '-i', editedPath, '-frames:v', '1', '-vf', 'scale=640:360', join(frames, `edited03-t${t}.png`)])
mkdirSync(evidence, { recursive: true })
const py = `
import sys
from PIL import Image, ImageDraw, ImageFont
frames, evidence = sys.argv[1], sys.argv[2]
times = ${JSON.stringify(times)}
rows = ${JSON.stringify(files.map((f) => [f.row, f.label]))}
def font(n):
    try: return ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf', n)
    except Exception: return ImageFont.load_default()
W,H = 640,360
def sheet(path, picks, cols_t, scale):
    w,h = int(W*scale), int(H*scale)
    img = Image.new('RGB', (len(cols_t)*w, len(picks)*(h+22)), (20,20,20))
    d = ImageDraw.Draw(img)
    for r,(row,label) in enumerate(picks):
        d.text((6, r*(h+22)+3), f'row {row} - {label}', fill=(255,255,255), font=font(14))
        for c,t in enumerate(cols_t):
            im = Image.open(f'{frames}/row{row:02d}-t{t}.png').convert('RGB').resize((w,h))
            img.paste(im, (c*w, r*(h+22)+22))
    img.save(path, quality=88)
sheet(f'{evidence}/contact-sheet-rows01-05.jpg', rows[:5], times, 0.6)
sheet(f'{evidence}/contact-sheet-rows06-10.jpg', rows[5:], times, 0.6)
# one frame per video, all ten
w,h = 384,216
img = Image.new('RGB', (5*w, 2*(h+22)), (20,20,20)); d = ImageDraw.Draw(img)
for i,(row,label) in enumerate(rows):
    x,y = (i%5)*w, (i//5)*(h+22)
    d.text((x+4,y+3), f'row {row} - {label}', fill=(255,255,255), font=font(13))
    img.paste(Image.open(f'{frames}/row{row:02d}-t2.2.png').convert('RGB').resize((w,h)), (x,y+22))
img.save(f'{evidence}/contact-sheet.jpg', quality=88)
# original row 3 vs the edited re-render
img = Image.new('RGB', (len(times)*w, 2*(h+22)), (20,20,20)); d = ImageDraw.Draw(img)
for r,(name,prefix) in enumerate([('row 3 as rendered by the dialog batch','row03'),('row 3 re-rendered after editing its text','edited03')]):
    d.text((4, r*(h+22)+3), name, fill=(255,255,255), font=font(13))
    for c,t in enumerate(times): img.paste(Image.open(f'{frames}/{prefix}-t{t}.png').convert('RGB').resize((w,h)), (c*w, r*(h+22)+22))
img.save(f'{evidence}/contact-sheet-edited-vs-original.jpg', quality=88)
`
execFileSync('python3', ['-I', '-c', py, frames, evidence])

const result = {
  generatedAt: new Date().toISOString(),
  batchId: A.batchId,
  counts: { csvRows: 10, mp4FilesFromDialogLinks: files.length, playable, distinctSha256: distinct, totalBytes: files.reduce((n, f) => n + f.bytes, 0) },
  files,
  editedReRender: { ...edited, sha256: sha(readFileSync(editedPath)), probe: JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'stream=codec_name,width,height:format=duration', '-of', 'json', editedPath], { encoding: 'utf8' })) },
}
writeFileSync(join(out, 'verify-report.json'), JSON.stringify(result, null, 2))
console.log(JSON.stringify(result.counts), files.map((f) => `${f.row}:${f.video?.codec}/${f.audio?.codec}/${f.durationSec}/${f.fullDecodeExit}/${f.equalsSinkHash}/${f.equalsIndexedDbHash}/vol${f.audio?.meanVolumeDb}`).join('\n'))
