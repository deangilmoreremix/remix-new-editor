// FIT-026: each recipient's video is fitted to that recipient's own line. Reads the manifest written by a real 10-recipient batch run
// (real Piper audio, real export) and checks, per recipient, that the exported file is as long as that recipient's speech needs.
import fs from 'node:fs'
const SRC = 'docs/evidence/smart-speech/batch-video/A-10-recipients/manifest.json'
const OUT = 'docs/evidence/smart-speech/modes/fit-recipients/per-recipient-fit.json'
const m = JSON.parse(fs.readFileSync(SRC, 'utf8'))
const start = m.config.startSec ?? 0
const rows = m.items.map((i) => {
  const needSec = +(start + i.speechSec).toFixed(2)
  const out = i.output.durationSec
  return { recipientId: i.recipientId, spokenChars: i.spokenText.length, speechSec: i.speechSec, needSec, plannedSec: i.output.plannedSec, exportedSec: out, slackSec: +(out - needSec).toFixed(2), holdsLine: out >= needSec - 0.05, tracksPlan: Math.abs(out - i.output.plannedSec) <= 0.1 }
})
const lens = rows.map((r) => r.exportedSec)
const spread = +(Math.max(...lens) - Math.min(...lens)).toFixed(2)
const verdict = { recipients: rows.length, allHoldTheirLine: rows.every((r) => r.holdsLine), allTrackPlan: rows.every((r) => r.tracksPlan), distinctLengths: new Set(lens).size, spreadSec: spread }
fs.writeFileSync(OUT, JSON.stringify({ source: SRC, verdict, rows }, null, 2))
console.log(JSON.stringify(verdict))
if (!(verdict.allHoldTheirLine && verdict.allTrackPlan && verdict.distinctLengths >= 5 && spread >= 0.5)) { console.error('FIT-026 check failed'); process.exit(1) }
