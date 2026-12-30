import { describe, expect, it } from 'vitest'
import { exportChecks, type ProbeResult } from '../localAI/qa/speechQa'
import { audioLevels, frameBrightness, isBlackFrame } from '../localAI/qa/mediaStats'
import { findPaidCalls } from '../localAI/qa/paidHosts'
import { qaForBatch, qaForRecipient } from '../localAI/qa/batchQa'

const by = (cs: ReturnType<typeof exportChecks>, id: string) => cs.find((c) => c.id === id)!
const good: ProbeResult = { hasVideo: true, hasAudio: true, durationSec: 8, videoDurationSec: 8, audioDurationSec: 8, videoCodec: 'avc', audioCodec: 'aac', container: 'mp4', frames: [{ atSec: 0.02, label: 'start', luma: 90, spread: 40 }, { atSec: 4, label: 'middle', luma: 110, spread: 50 }, { atSec: 7.9, label: 'end', luma: 100, spread: 45 }], audioLevels: { rms: 0.1, peak: 0.6, clippedFraction: 0, silentFraction: 0.2, seconds: 8 } }

describe('mediaStats', () => {
  it('measures brightness and spread of real pixels', () => {
    const black = new Uint8ClampedArray(4 * 100).fill(0)
    const grey = new Uint8ClampedArray(4 * 100).fill(128)
    expect(isBlackFrame(frameBrightness(black))).toBe(true)
    expect(isBlackFrame(frameBrightness(grey))).toBe(false)
    const noisy = Uint8ClampedArray.from({ length: 400 }, (_, i) => (i % 8 < 4 ? 0 : 255))
    expect(frameBrightness(noisy, 1).spread).toBeGreaterThan(50)
  })
  it('measures level, clipping and silent windows', () => {
    const sr = 1000
    const tone = Float32Array.from({ length: 2000 }, (_, i) => 0.4 * Math.sin(i / 3))
    expect(audioLevels([tone], sr).rms).toBeGreaterThan(0.2)
    expect(audioLevels([new Float32Array(2000)], sr)).toMatchObject({ rms: 0, silentFraction: 1 })
    expect(audioLevels([new Float32Array(2000).fill(1)], sr).clippedFraction).toBe(1)
    const half = audioLevels([tone, new Float32Array(2000)], sr)
    expect(half.silentFraction).toBeCloseTo(0.5, 1)
  })
})

describe('exportChecks (the real file)', () => {
  it('passes a good file and lists every check it ran', () => {
    const cs = exportChecks({ probe: good, planSec: 8, previewSec: 8 })
    expect(cs.filter((c) => c.status !== 'pass')).toEqual([])
    expect(cs.map((c) => c.id)).toEqual(expect.arrayContaining(['container', 'videoStream', 'audioStream', 'duration', 'previewDuration', 'drift', 'blackFrames', 'exportSilent', 'exportClip']))
  })
  it('a file that cannot be read is a hard failure', () => {
    expect(exportChecks({ probe: null })).toEqual([expect.objectContaining({ id: 'container', status: 'fail', hard: true })])
  })
  it('detects black frames at the start, and an entirely black video', () => {
    const start = { ...good, frames: [{ atSec: 0, label: 'start' as const, luma: 1, spread: 1 }, good.frames![1], good.frames![2]] }
    expect(by(exportChecks({ probe: start }), 'blackFrames')).toMatchObject({ status: 'warn' })
    expect(by(exportChecks({ probe: start }), 'blackFrames').detail).toMatch(/start/)
    const all = { ...good, frames: good.frames!.map((f) => ({ ...f, luma: 0, spread: 0 })) }
    expect(by(exportChecks({ probe: all }), 'blackFrames')).toMatchObject({ status: 'fail', hard: true })
  })
  it('detects silent and clipped exported audio from decoded levels', () => {
    expect(by(exportChecks({ probe: { ...good, audioLevels: { rms: 0, peak: 0, clippedFraction: 0, silentFraction: 1, seconds: 8 } } }), 'exportSilent').status).toBe('fail')
    expect(by(exportChecks({ probe: { ...good, audioLevels: { rms: 0.2, peak: 1, clippedFraction: 0.02, silentFraction: 0, seconds: 8 } } }), 'exportClip').status).toBe('warn')
    expect(by(exportChecks({ probe: { ...good, audioLevels: { rms: 0.05, peak: 0.2, clippedFraction: 0, silentFraction: 0.95, seconds: 8 } } }), 'exportSilent').status).toBe('warn')
  })
  it('does not count what it could not decode as passed', () => {
    const cs = exportChecks({ probe: { ...good, frames: undefined, audioLevels: undefined } })
    expect(by(cs, 'blackFrames').status).toBe('not-checked')
    expect(by(cs, 'exportSilent').status).toBe('not-checked')
    expect(by(cs, 'exportClip').status).toBe('not-checked')
  })
  it('compares the file with the plan and the preview, and audio with video', () => {
    expect(by(exportChecks({ probe: { ...good, durationSec: 9 }, planSec: 8 }), 'duration').status).toBe('warn')
    expect(by(exportChecks({ probe: good, previewSec: 6 }), 'previewDuration').status).toBe('warn')
    expect(by(exportChecks({ probe: { ...good, audioDurationSec: 7 } }), 'drift').status).toBe('warn')
  })
  it('a missing audio stream fails only when sound was expected', () => {
    const silentFile = { ...good, hasAudio: false, audioDurationSec: undefined, audioLevels: undefined }
    expect(by(exportChecks({ probe: silentFile }), 'audioStream').status).toBe('fail')
    expect(by(exportChecks({ probe: silentFile, audioExpected: false }), 'audioStream').status).toBe('pass')
    expect(by(exportChecks({ probe: { ...good, hasVideo: false } }), 'videoStream').status).toBe('fail')
  })
})

describe('paid service detection', () => {
  it('finds paid hosts, drops query strings (and any text in them), and ignores free ones', () => {
    const calls = findPaidCalls(['https://huggingface.co/x/model.onnx', 'https://api.minimax.io/v1/t2a?text=Hi%20Sarah', 'https://api.minimax.io/v1/t2a?text=other', 'https://x.app/api/agent-audio'])
    expect(calls.map((c) => [c.service, c.count])).toEqual([['MiniMax', 2], ["The app's paid generation routes", 1]])
    expect(JSON.stringify(calls)).not.toMatch(/Sarah/)
    expect(findPaidCalls(['https://cdn.jsdelivr.net/a.js', 'blob:http://x/1'])).toEqual([])
  })
  it('does not mistake a source file the app serves for a call (muapi.js on the dev server)', () => {
    expect(findPaidCalls(['http://127.0.0.1:5811/src/lib/muapi.js', 'http://127.0.0.1:5811/src/data/askKb/muapi-studio.json?import', 'http://127.0.0.1:5811/src/lib/openaiKeyHeader.js'], '127.0.0.1:5811')).toEqual([])
    expect(findPaidCalls(['http://127.0.0.1:5811/api/agent-audio'], '127.0.0.1:5811')).toHaveLength(1)
    expect(findPaidCalls(['https://api.muapi.ai/api/v1/x'])[0]?.service).toBe('MuAPI')
    expect(findPaidCalls(['https://abc.supabase.co/functions/v1/muapi-proxy'])[0]?.service).toBe('MuAPI')
  })
})

describe('batch recipient QA', () => {
  const ok = { id: 'r1', label: 'Sarah / Acme', name: 'Sarah', business: 'Acme Dental', texts: ['Hi Sarah', 'Acme Dental'] }
  it('passes a resolved recipient and blocks one with a raw token or a missing business', () => {
    expect(qaForRecipient(ok)).toMatchObject({ blocked: false, summary: { ok: true } })
    const bad = qaForRecipient({ ...ok, id: 'r2', texts: ['Hi {{firstName}}', 'Acme Dental'] })
    expect(bad.blocked).toBe(true)
    expect(bad.firstProblem).toMatch(/Personalization filled in/)
    expect(qaForRecipient({ ...ok, texts: ['Hi Sarah'] }).checks.find((c) => c.id === 'recipientBusiness')?.status).toBe('fail')
  })
  it('QA-023: another recipient\u2019s business inside this recipient\u2019s offer is a leak, a shorter name inside this recipient\u2019s own business is not', () => {
    const others = [{ id: 'r9', name: 'Marcus', business: 'Blue Lake Veterinary' }, { id: 'r8', name: 'Dan', business: 'Maple' }]
    const leak = qaForRecipient({ ...ok, offer: 'Free tasting as loved by Blue Lake Veterinary', texts: ['Hi Sarah', 'Acme Dental', 'Free tasting as loved by Blue Lake Veterinary'], others })
    const row = leak.checks.find((c) => c.id === 'personalizedContent')
    expect(row?.status).toBe('fail')
    expect(row?.detail).toContain('another recipient’s business "Blue Lake Veterinary"')
    expect(leak.blocked).toBe(true)
    // "Maple" is part of this recipient's own business name: not a leak
    const own = qaForRecipient({ id: 'r1', name: 'Sarah', business: 'Maple Dental', texts: ['Hi Sarah', 'Maple Dental'], others })
    expect(own.checks.find((c) => c.id === 'personalizedContent')?.status).toBe('pass')
  })
  it('summarises a batch and names the blocked recipients', () => {
    const r = qaForBatch([ok, { ...ok, id: 'r2', texts: ['{{x}}'] }])
    expect(r.ok).toBe(false)
    expect(r.blockedIds).toEqual(['r2'])
  })
  it('checks the language and the exported file when given', () => {
    const r = qaForRecipient({ ...ok, script: 'Hello Sarah welcome', language: 'ar' })
    expect(r.checks.find((c) => c.id === 'language')?.status).toBe('warn')
    const f = qaForRecipient({ ...ok, probe: { ...good, hasAudio: false } })
    expect(f.blocked).toBe(true)
  })
})

describe('paid detection ignores static pictures on a provider CDN', () => {
  it('does not count a model icon on the MuAPI image CDN, but counts its API', () => {
    expect(findPaidCalls(['https://cdn.muapi.ai/models/gemini.png'], 'app.example')).toEqual([])
    expect(findPaidCalls(['https://api.muapi.ai/api/v1/x?k=1'], 'app.example')[0]?.service).toBe('MuAPI')
  })
})

describe('a silent file is only a problem when sound was planned', () => {
  const silent = { container: 'MP4', durationSec: 5, hasVideo: true, hasAudio: true, videoCodec: 'avc', audioCodec: 'aac', videoDurationSec: 5, audioDurationSec: 5, audioLevels: { rms: 0, peak: 0, clippedFraction: 0, silentFraction: 1, seconds: 5 } } as ProbeResult
  it('passes when no sound was planned, fails when it was', () => {
    expect(exportChecks({ probe: silent, planSec: 5, audioExpected: false }).find((c) => c.id === 'exportSilent')?.status).toBe('pass')
    expect(exportChecks({ probe: silent, planSec: 5, audioExpected: true }).find((c) => c.id === 'exportSilent')?.status).toBe('fail')
  })
})
