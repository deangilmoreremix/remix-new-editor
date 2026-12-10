// @vitest-environment node
import { describe, it, expect } from 'vitest'
import { createCanvas } from '@napi-rs/canvas'
import { pickFrames, sampleCount, candidateTimes, dHash, hamming, faceScore, type SampledFrame } from '..'

/** Real pixels: a sharp checker/stripe scene, optionally blurred, darkened or shifted. */
function scene(kind: 'sharp' | 'blurry' | 'dark' | 'flat' | 'stripes' | 'rings', shift = 0): SampledFrame['image'] {
  const c = createCanvas(160, 90), x = c.getContext('2d')
  x.fillStyle = kind === 'dark' ? '#050505' : kind === 'flat' ? '#808080' : '#e8e8e8'; x.fillRect(0, 0, 160, 90)
  if (kind === 'sharp' || kind === 'blurry' || kind === 'dark') {
    for (let i = 0; i < 160; i += 7) { x.fillStyle = (Math.floor(i / 7) + shift) % 2 ? (kind === 'dark' ? '#202020' : '#101010') : (kind === 'dark' ? '#0a0a0a' : '#dddddd'); x.fillRect(i, 10, 7, 70) }
    if (kind === 'blurry') { x.filter = 'blur(6px)'; x.drawImage(c as never, 0, 0) }
  } else if (kind === 'stripes') { for (let i = 0; i < 160; i += 5) { x.fillStyle = Math.floor(i / 5 + shift) % 3 ? '#111' : '#eee'; x.fillRect(i, 0, 5, 90) } }
  else if (kind === 'rings') { x.strokeStyle = '#111'; x.lineWidth = 4; for (let r = 5; r < 80; r += 10) { x.beginPath(); x.arc(80 + shift, 45, r, 0, 7); x.stroke() } }
  const d = x.getImageData(0, 0, 160, 90)
  return { data: d.data as unknown as Uint8ClampedArray, width: 160, height: 90 }
}
const F = (time: number, image: SampledFrame['image'], faces: SampledFrame['faces'] = null): SampledFrame => ({ time, image, faces })

describe('frame sampling', () => {
  it('samples 12-30 frames, fewer on weak devices, spaced inside the video', () => {
    expect(sampleCount(10)).toBe(12); expect(sampleCount(600, 8)).toBe(30); expect(sampleCount(600, 2)).toBe(12); expect(sampleCount(600, 4)).toBe(20)
    const t = candidateTimes(100, 20)
    expect(t).toHaveLength(20); expect(t[0]).toBeGreaterThan(5); expect(t[19]).toBeLessThan(95)
  })
})

describe('frame picking', () => {
  it('rejects dark, blurry, flat and duplicate frames and says why', () => {
    const r = pickFrames([F(1, scene('sharp')), F(2, scene('dark')), F(3, scene('blurry')), F(4, scene('flat')), F(5, scene('sharp')), F(6, scene('stripes'))])
    const why = Object.fromEntries(r.rejected.map((x) => [x.time, x.reason]))
    expect(why[2]).toBe('too dark'); expect(why[3]).toBe('blurry'); expect(why[4]).toBe('flat or corrupted'); expect(why[5]).toBe('near-duplicate')
    expect(r.picks.map((p) => p.time).sort()).toEqual([1, 6])
  })
  it('prefers frames with a clear, well-framed face when faces were checked', () => {
    const good = F(1, scene('sharp'), [{ x: 0.4, y: 0.25, w: 0.2, h: 0.3 }])
    const cut = F(2, scene('stripes'), [{ x: -0.02, y: 0.2, w: 0.25, h: 0.3 }])
    const none = F(3, scene('rings'), [])
    const r = pickFrames([cut, none, good])
    expect(r.facesChecked).toBe(true)
    expect(r.picks[0].time).toBe(1)
    expect(r.picks.find((p) => p.time === 2)!.reasons).toContain('face cut by the edge')
  })
  it('works without any face detector and says so through facesChecked', () => {
    const r = pickFrames([F(1, scene('sharp')), F(2, scene('stripes'))])
    expect(r.facesChecked).toBe(false); expect(r.picks.length).toBe(2)
  })
  it('returns at most six, favouring variety', () => {
    const frames = Array.from({ length: 20 }, (_, i) => F(i, i % 2 ? scene('stripes', i % 5) : scene('rings', i % 7)))
    const r = pickFrames(frames)
    expect(r.picks.length).toBeLessThanOrEqual(6)
  })
  it('perceptual hash: same picture is distance 0, different pictures differ', () => {
    expect(hamming(dHash(scene('sharp')), dHash(scene('sharp')))).toBe(0)
    expect(hamming(dHash(scene('stripes')), dHash(scene('rings')))).toBeGreaterThan(6)
  })
  it('face scoring only uses positions', () => {
    expect(faceScore([]).reasons).toEqual(['no face'])
    expect(faceScore([{ x: 0.4, y: 0.3, w: 0.2, h: 0.3 }]).score).toBe(100)
  })
})
