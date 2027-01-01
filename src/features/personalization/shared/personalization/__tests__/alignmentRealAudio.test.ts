/**
 * ALN-019 natural pauses, ALN-020 silence trimming, ALN-021 offset correction, measured on REAL speech: Piper (en_US-lessac-medium) made the
 * audio, Whisper (whisper-base_timestamped, the model the app uses for timing) heard it, ffmpeg/ffprobe measured it. Skipped unless
 * REAL_AUDIO_DIR is set (it needs a Piper voice and the Whisper model download):
 *   REAL_AUDIO_DIR=<dir> PIPER_VOICE=<en_US-lessac-medium.onnx> NODE_USE_ENV_PROXY=1 npx vitest run --exclude ".claude/**" <this file>
 * It writes <dir>/real-audio-results.json. Whisper timing is itself about 0.1-0.25 s uncertain on word starts, so the tolerances say so.
 */
import { describe, expect, it } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { silenceBounds } from '../localAI/alignment/silence'
import { applyPauses, estimateOffset, planPauses, shiftWords } from '../localAI/alignment/timingAdjust'
import { planSpeechFit } from '../../../../../lib/editor/agent/speechFit.js'

const DIR = process.env.REAL_AUDIO_DIR
const VOICE = process.env.PIPER_VOICE || ''
const LINE = 'Hi Sarah, welcome to Acme Dental. Teeth whitening for fifty dollars. Call us today.'
const run = DIR ? describe : describe.skip

const sh = (cmd: string[]) => execFileSync(cmd[0], cmd.slice(1), { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 1 << 26 })
const dur = (f: string) => Number(sh(['ffprobe', '-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', f]).trim())
function readWav(f: string): { samples: Float32Array; rate: number } {
  const buf = fs.readFileSync(f), dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength)
  let off = 12, rate = 0
  while (off < buf.length - 8) { const id = buf.toString('ascii', off, off + 4), size = dv.getUint32(off + 4, true); if (id === 'fmt ') rate = dv.getUint32(off + 12, true); if (id === 'data') { const n = size / 2, s = new Float32Array(n); for (let i = 0; i < n; i++) s[i] = dv.getInt16(off + 8 + i * 2, true) / 32768; return { samples: s, rate } } off += 8 + size }
  throw new Error('no data')
}
function writeWav(f: string, samples: Float32Array, rate: number) {
  const n = samples.length, dv = new DataView(new ArrayBuffer(44 + n * 2)), w = (o: number, s: string) => { for (let i = 0; i < s.length; i++) dv.setUint8(o + i, s.charCodeAt(i)) }
  w(0, 'RIFF'); dv.setUint32(4, 36 + n * 2, true); w(8, 'WAVE'); w(12, 'fmt '); dv.setUint32(16, 16, true); dv.setUint16(20, 1, true); dv.setUint16(22, 1, true); dv.setUint32(24, rate, true); dv.setUint32(28, rate * 2, true); dv.setUint16(32, 2, true); dv.setUint16(34, 16, true); w(36, 'data'); dv.setUint32(40, n * 2, true)
  for (let i = 0; i < n; i++) dv.setInt16(44 + i * 2, Math.max(-1, Math.min(1, samples[i])) * 32767, true)
  fs.writeFileSync(f, Buffer.from(dv.buffer))
}
/** First and last sound found by ffmpeg silencedetect at -40 dB: an independent measure of where speech starts and ends. */
function soundSpan(f: string): { first: number; last: number; total: number } {
  const total = dur(f)
  const out = sh(['sh', '-c', `ffmpeg -hide_banner -i "${f}" -af silencedetect=noise=-40dB:d=0.1 -f null - 2>&1 || true`])
  const st = [...out.matchAll(/silence_start: (-?[\d.]+)/g)].map((m) => Number(m[1])), en = [...out.matchAll(/silence_end: ([\d.]+)/g)].map((m) => Number(m[1]))
  const first = st.length && st[0] <= 0.01 && en.length ? en[0] : 0
  const last = st.length && (st.length > en.length || Math.abs(en[en.length - 1] - total) < 0.05) ? st[st.length - 1] : total
  return { first, last, total }
}
const heardWords = (f: string): Array<{ word: string; startSec: number; endSec: number }> => JSON.parse(fs.readFileSync(f, 'utf8')).words
const lev = (a: string, b: string) => { let prev = Array.from({ length: b.length + 1 }, (_, j) => j); for (let i = 1; i <= a.length; i++) { const cur = [i]; for (let j = 1; j <= b.length; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); prev = cur } return 1 - prev[b.length] / Math.max(a.length, b.length, 1) }
const norm = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '')

run('on real speech (Piper voice, Whisper, ffmpeg)', () => {
  it('measures silence trimming, offset correction and pauses', () => {
    const d = DIR as string
    fs.mkdirSync(d, { recursive: true })
    const p = (n: string) => path.join(d, n)
    // real speech
    sh(['python3', '-m', 'piper', '-m', VOICE, '-f', p('speech.wav'), '--', LINE])
    // the same speech with 1.2 s of silence in front and 1.5 s behind (what a recording or a padded export looks like)
    sh(['ffmpeg', '-y', '-v', 'error', '-i', p('speech.wav'), '-af', 'adelay=1200|1200,apad=pad_dur=1.5', p('padded.wav')])
    // the same speech arriving 0.4 s late (a shifted file)
    sh(['ffmpeg', '-y', '-v', 'error', '-i', p('speech.wav'), '-af', 'adelay=400|400', p('late.wav')])
    const real = readWav(p('speech.wav'))
    const pausePlanFromHeard = () => 0
    void pausePlanFromHeard
    // first Whisper pass on what exists; the pause file comes after the plan is made from these words
    const ww = (items: Array<[string, string]>) => execFileSync('node', ['scripts/speech-live/align/whisperWords.mjs', ...items.flatMap(([f, o]) => [f, 'en', o])], { encoding: 'utf8', env: { ...process.env }, stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 1 << 26 })
    ww([[p('speech.wav'), p('speech.words.json')], [p('padded.wav'), p('padded.words.json')], [p('late.wav'), p('late.words.json')]])
    const speechWords = heardWords(p('speech.words.json'))

    // ── ALN-020 silence trimming ──────────────────────────────────────────────────────────────────────────────────────
    const trim: Record<string, unknown> = {}
    for (const name of ['speech', 'padded']) {
      const { samples, rate } = readWav(p(`${name}.wav`))
      const b = silenceBounds(samples, rate)
      const ff = soundSpan(p(`${name}.wav`))
      const fit = planSpeechFit({ audioSec: ff.total, timing: { speechStartSec: b.startSec, speechEndSec: b.endSec, source: 'transcribed', verified: true }, target: { availableSec: b.endSec - b.startSec + 0.4, canTrim: true, canExtend: false }, speed: 1, speedMax: 1.2 })
      const out = p(`${name}-trimmed.wav`)
      if (fit.trimStartSec !== undefined) sh(['ffmpeg', '-y', '-v', 'error', '-ss', String(fit.trimStartSec), '-t', String(fit.lengthSec), '-i', p(`${name}.wav`), out]); else fs.copyFileSync(p(`${name}.wav`), out)
      trim[name] = { fileSec: ff.total, ffmpegFirstSound: ff.first, ffmpegLastSound: ff.last, silenceBoundsStart: +b.startSec.toFixed(3), silenceBoundsEnd: +b.endSec.toFixed(3), silentSec: +b.silentSec.toFixed(3), plan: { trimStartSec: fit.trimStartSec, lengthSec: fit.lengthSec }, trimmedFile: path.basename(out) }
      expect(Math.abs(b.startSec - ff.first)).toBeLessThan(0.1)
      expect(Math.abs(b.endSec - ff.last)).toBeLessThan(0.15)
    }
    ww([[p('speech-trimmed.wav'), p('speech-trimmed.words.json')], [p('padded-trimmed.wav'), p('padded-trimmed.words.json')]])
    for (const name of ['speech', 'padded']) {
      const before = heardWords(p(`${name}.words.json`)).map((w) => norm(w.word)).join(''), after = heardWords(p(`${name}-trimmed.words.json`)).map((w) => norm(w.word)).join('')
      const t = trim[name] as Record<string, unknown>
      Object.assign(t, { trimmedFileSec: dur(p(`${name}-trimmed.wav`)), removedSec: +((t.fileSec as number) - dur(p(`${name}-trimmed.wav`))).toFixed(3), sameWordsHeardAfter: before === after, wordsBefore: before, wordsAfter: after })
      expect(after).toBe(before) // nothing was cut off
    }
    expect((trim.padded as { removedSec: number }).removedSec).toBeGreaterThan(2.3)

    // ── ALN-021 offset correction ─────────────────────────────────────────────────────────────────────────────────────
    const lateWords = heardWords(p('late.words.json'))
    const est = estimateOffset(speechWords, lateWords)!
    const offset = { realShiftSec: 0.4, measured: est, residualAfterCorrectionMaxSec: est.residualSec, residualBeforeMaxSec: est.maxDeltaSec, correctedFirstWordSec: shiftWords(speechWords, est.offsetSec)![0].startSec, heardFirstWordSec: lateWords[0].startSec }
    expect(Math.abs(est.offsetSec - 0.4)).toBeLessThan(0.08)
    expect(offset.residualAfterCorrectionMaxSec).toBeLessThan(0.15)
    expect(offset.residualBeforeMaxSec).toBeGreaterThan(0.35)

    // ── ALN-019 natural pauses ────────────────────────────────────────────────────────────────────────────────────────
    const info = { words: speechWords, script: speechWords.map((w) => w.word).join(' ') }
    const plan = planPauses(info, { sentenceSec: 0.6, clauseSec: 0.25 }, { samples: real.samples, sampleRate: real.rate })
    const applied = applyPauses(real.samples, real.rate, speechWords, plan)
    writeWav(p('paused.wav'), applied.samples, real.rate)
    ww([[p('paused.wav'), p('paused.words.json')]])
    const pausedHeard = heardWords(p('paused.words.json'))
    const silences = (f: string) => { const out = sh(['sh', '-c', `ffmpeg -hide_banner -i "${f}" -af silencedetect=noise=-45dB:d=0.1 -f null - 2>&1 || true`]); const st = [...out.matchAll(/silence_start: (-?[\d.]+)/g)].map((m) => Number(m[1])); const du = [...out.matchAll(/silence_duration: ([\d.]+)/g)].map((m) => Number(m[1])); return st.map((a, i) => ({ startSec: +a.toFixed(3), durSec: +(du[i] ?? NaN).toFixed(3) })) }
    const pausedFileSec = dur(p('paused.wav')), originalSec = dur(p('speech.wav'))
    const silBefore = silences(p('speech.wav')), silAfter = silences(p('paused.wav'))
    const overlap = estimateOffset(applied.words, pausedHeard)
    const longest = (sil: Array<{ startSec: number; durSec: number }>, around: number) => sil.filter((x) => x.startSec - 0.3 <= around && x.startSec + x.durSec + 0.3 >= around).reduce((m, x) => Math.max(m, x.durSec), 0)
    // for every inserted pause: the silence at that place before and after, found by ffmpeg
    const perPause = plan.map((q) => { const shifted = q.atSec + plan.filter((x) => x.atSec < q.atSec).reduce((s2, x) => s2 + x.addSec, 0) + q.addSec / 2; return { kind: q.kind, afterWord: q.afterWord, addedSec: q.addSec, silenceThereBeforeSec: longest(silBefore, q.atSec), silenceThereAfterSec: longest(silAfter, shifted), wanted: q.kind === 'sentence' ? 0.6 : 0.25 } })
    const pauses = { sentenceSecWanted: 0.6, clauseSecWanted: 0.25, inserted: plan, addedSec: applied.addedSec, originalFileSec: originalSec, pausedFileSec, fileLongerBySec: +(pausedFileSec - originalSec).toFixed(3), perPause, wordTimesPredictedVersusHeard: overlap, textSimilarityBeforeAfter: +lev(speechWords.map((w) => norm(w.word)).join(''), pausedHeard.map((w) => norm(w.word)).join('')).toFixed(3) }
    fs.writeFileSync(p('real-audio-results.json'), JSON.stringify({ voice: path.basename(VOICE), line: LINE, whisper: 'onnx-community/whisper-base_timestamped', trim, offset, pauses: { ...pauses, heardAfter: pausedHeard.map((x) => x.word).join(' '), heardBefore: speechWords.map((x) => x.word).join(' ') } }, null, 2))
    expect(Math.abs(pauses.fileLongerBySec - applied.addedSec)).toBeLessThan(0.02)
    expect(pauses.textSimilarityBeforeAfter).toBeGreaterThan(0.85) // Whisper may mis-hear one word; no word was cut
    expect(plan.length).toBeGreaterThan(0)
    expect(overlap!.residualSec).toBeLessThan(0.25) // the planned word times fit what Whisper heard in the new file (after one common shift)
    // every inserted pause is real silence of about the wanted length (ffmpeg silencedetect, -45 dB)
    for (const q of perPause) { expect(q.silenceThereAfterSec).toBeGreaterThanOrEqual(q.wanted - 0.08); expect(q.silenceThereAfterSec).toBeGreaterThan(q.silenceThereBeforeSec) }
  }, 15 * 60 * 1000)
})
