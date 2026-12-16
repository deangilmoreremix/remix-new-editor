import { describe, expect, it } from 'vitest'
import fixture from './fixtures/real-speech-envelope.json'
import { addRegion, cutListCsv, cutListText, detectRegions, normalizeRegions, protectSpeech, removeRegion, savedSeconds, updateRegion } from '../silenceIntel'

const env = Float32Array.from(fixture.envelope)
const DUR = 17500

describe('pauses found in REAL speech (6 s speech, 2.5 s gap, 6 s speech, 3 s gap)', () => {
  const regions = detectRegions(env, fixture.windowMs)
  it('finds both inserted pauses and nothing inside the speech', () => {
    expect(regions).toHaveLength(2)
    for (const [r, [s, e]] of regions.map((r, i) => [r, fixture.truth[i]!] as const)) {
      expect(r.startMs).toBeGreaterThanOrEqual(s! - 100); expect(r.startMs).toBeLessThanOrEqual(s! + 400)   // starts just after the speech ends
      expect(r.endMs).toBeLessThanOrEqual(e! + 100); expect(r.endMs).toBeGreaterThanOrEqual(e! - 400)       // ends just before the next speech
    }
  })
  it('reports the time the pauses add up to', () => {
    expect(savedSeconds(regions)).toBeGreaterThan(4); expect(savedSeconds(regions)).toBeLessThan(5.5)
  })
  it('finds fewer, longer pauses when asked for a longer minimum, and none when asked for very long ones', () => {
    expect(detectRegions(env, fixture.windowMs, { minSilenceMs: 2600 })).toHaveLength(1)
    expect(detectRegions(env, fixture.windowMs, { minSilenceMs: 9000 })).toHaveLength(0)
  })
})

describe('editing the list', () => {
  const base = [{ id: 'a', startMs: 1000, endMs: 3000, source: 'auto' as const }, { id: 'b', startMs: 6000, endMs: 8000, source: 'auto' as const }]
  it('edits a region, marks it as the customer’s, and keeps the list sorted and inside the video', () => {
    const r = updateRegion(base, 'b', { startMs: 5000, endMs: 99999 }, DUR)
    expect(r[1]).toMatchObject({ id: 'b', startMs: 5000, endMs: DUR, source: 'manual' })
  })
  it('merges overlapping regions and drops ones that are too short', () => {
    expect(normalizeRegions([{ id: 'x', startMs: 0, endMs: 2000, source: 'auto' }, { id: 'y', startMs: 1500, endMs: 4000, source: 'manual' }], DUR)).toEqual([{ id: 'x', startMs: 0, endMs: 4000, source: 'manual' }])
    expect(normalizeRegions([{ id: 'x', startMs: 0, endMs: 100, source: 'auto' }], DUR)).toEqual([])
  })
  it('adds and removes regions', () => {
    const added = addRegion(base, 4000, 5000, DUR)
    expect(added.map((r) => r.startMs)).toEqual([1000, 4000, 6000]); expect(added[1]!.source).toBe('manual')
    expect(removeRegion(added, 'a').map((r) => r.startMs)).toEqual([4000, 6000])
  })
  it('lets speech detection only REMOVE pauses (never add), with a safety margin', () => {
    const speech = [{ startMs: 7900, endMs: 9000 }]
    expect(protectSpeech(base, speech).map((r) => r.id)).toEqual(['a'])
    expect(protectSpeech(base, [])).toEqual(base)
    expect(protectSpeech(base, [{ startMs: 3050, endMs: 3100 }]).map((r) => r.id)).toEqual(['b'])  // within the 120 ms margin of region a
  })
  it('writes a readable list and a CSV with seconds', () => {
    const t = cutListText(base, DUR)
    expect(t).toMatch(/1\. 0:01\.00 – 0:03\.00 {2}\(2\.0 s\)/); expect(t).toMatch(/Total saved: 4 s/)
    expect(cutListText([], DUR)).toBe('No pauses to trim.')
    expect(cutListCsv(base)).toBe('start_seconds,end_seconds,duration_seconds\n1.000,3.000,2.000\n6.000,8.000,2.000\n')
  })
})
