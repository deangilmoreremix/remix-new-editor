#!/usr/bin/env node
/**
 * Contact sheet for the render-defect check: one frame per MP4 at each requested time, tiled left to right, one row per time.
 * usage: node contact-defects.mjs --dir /tmp/rh-defects/remix/before --prefix remix-9x16 --times 2.0,4.5 --out sheet.png [--height 480]
 */
import { execFileSync } from 'node:child_process'
import { readdirSync, mkdtempSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'

const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d }
const dir = arg('dir'), prefix = arg('prefix'), out = arg('out'), height = Number(arg('height', '480'))
const times = arg('times', '2.0,4.5').split(',').map(Number)
const files = readdirSync(dir).filter((f) => f.startsWith(prefix + '-') && f.endsWith('.mp4')).sort()
if (!files.length) { console.error('no mp4 files for', prefix, 'in', dir); process.exit(2) }
const tmp = mkdtempSync(join(tmpdir(), 'contact-'))
let n = 0
for (const t of times) for (const f of files) {
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-ss', String(t), '-i', join(dir, f), '-frames:v', '1', '-vf', `scale=-2:${height}`, join(tmp, `f-${String(n++).padStart(3, '0')}.png`)])
}
execFileSync('ffmpeg', ['-v', 'error', '-y', '-framerate', '1', '-i', join(tmp, 'f-%03d.png'), '-vf', `tile=${files.length}x${times.length}:padding=6:color=0x222222`, '-frames:v', '1', out])
rmSync(tmp, { recursive: true, force: true })
console.log('wrote', out, `${files.length} files x ${times.length} times`)
