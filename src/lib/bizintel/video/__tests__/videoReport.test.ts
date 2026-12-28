// @vitest-environment node
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { describe, expect, it } from 'vitest'
import { analyzeVideoFile, buildVideoReport } from '../videoReport'

const hasMediaInfo = (() => { try { createRequire(import.meta.url).resolve('mediainfo.js'); return true } catch { return false } })()
const load = async () => createRequire(import.meta.url)('mediainfo.js')
const file = (n: string) => new Blob([readFileSync(new URL(`./fixtures/${n}`, import.meta.url))])

describe('buildVideoReport (pure)', () => {
  it('flags HEVC, VFR, 10-bit and a late moov atom', () => {
    const r = buildVideoReport({ media: { track: [
      { '@type': 'General', Format: 'MPEG-4', Duration: '10.5', IsStreamable: 'No', FileSize: '20000000' },
      { '@type': 'Video', Format: 'HEVC', Width: '1920', Height: '1080', FrameRate_Mode: 'VFR', BitDepth: '10', BitRate: '12000000', ChromaSubsampling: '4:2:0' },
    ] } })
    const codes = r.checks.map((c) => c.code)
    expect(codes).toEqual(expect.arrayContaining(['codec', 'vfr', 'bitdepth', 'bitrate', 'faststart', 'size', 'audio']))
    expect(r.durationSeconds).toBe(10.5)
  })
  it('refuses to run without a loader', async () => { await expect(analyzeVideoFile(file('tiny.mp4'))).rejects.toThrow(/not available/) })
  it('handles an empty result', () => { expect(buildVideoReport({}).checks[0]!.code).toBe('no-video') })
})

describe.skipIf(!hasMediaInfo)('analyzeVideoFile with real MediaInfo', () => {
  it('reads an H.264/AAC MP4 and finds no problems', async () => {
    const r = await analyzeVideoFile(file('tiny.mp4'), { load })
    expect(r.container).toBe('MPEG-4')
    expect(r.video[0]).toMatchObject({ codec: 'AVC', width: 160, height: 90 })
    expect(r.video[0]!.fps).toBeCloseTo(10, 1)
    expect(r.audio[0]!.codec).toBe('AAC')
    expect(r.durationSeconds).toBeGreaterThan(0.9)
    expect(r.durationSeconds).toBeLessThan(1.3)
    expect(r.checks.some((c) => c.severity === 'warn')).toBe(false)
  }, 60000)
  it('warns about 10-bit 4:2:2', async () => {
    const r = await analyzeVideoFile(file('tiny-10bit.mp4'), { load })
    const codes = r.checks.filter((c) => c.severity === 'warn').map((c) => c.code)
    expect(codes).toContain('bitdepth')
    expect(codes).toContain('chroma')
  }, 60000)
})
