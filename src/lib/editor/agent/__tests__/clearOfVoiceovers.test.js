import { describe, it, expect } from 'vitest'
import { clearOfVoiceovers, placeBookend } from '../speechModes.js'

describe('clearOfVoiceovers', () => {
  it('keeps a free start', () => {
    expect(clearOfVoiceovers(0, 2, [{ startSec: 5, endSec: 8 }])).toBe(0)
  })
  it('moves a line that would run into a voiceover to just after it', () => {
    expect(clearOfVoiceovers(4, 2, [{ startSec: 5, endSec: 8 }])).toBeCloseTo(8.15)
  })
  it('steps past several voiceovers in a row', () => {
    expect(clearOfVoiceovers(0, 3, [{ startSec: 0, endSec: 2 }, { startSec: 2.1, endSec: 4 }])).toBeCloseTo(4.15)
  })
  it('ignores empty or invalid windows', () => {
    expect(clearOfVoiceovers(1, 2, [{ startSec: NaN, endSec: 3 }, { startSec: 4, endSec: 4 }])).toBe(1)
  })
})

describe('placeBookend (intro and outro never land on a voiceover)', () => {
  it('puts the intro at 0 and the outro at the end of the video when nothing is in the way', () => {
    expect(placeBookend('start', 2, 12, [])).toMatchObject({ startSec: 0, moved: false, note: '' })
    expect(placeBookend('end', 2, 12, [{ startSec: 3, endSec: 6 }])).toMatchObject({ startSec: 10, moved: false })
  })
  it('moves an intro that would overlap a scene voiceover to just after it, and says so', () => {
    const r = placeBookend('start', 2.5, 12, [{ startSec: 0.5, endSec: 8 }])
    expect(r.startSec).toBeCloseTo(8.15); expect(r.moved).toBe(true)
    expect(r.note).toMatch(/introduction starts at 8\.2 s instead of 0\.0 s/)
    const w = [{ startSec: 0.5, endSec: 8 }]
    expect(r.startSec >= w[0].endSec || r.startSec + 2.5 <= w[0].startSec).toBe(true)
  })
  it('moves an outro that would overlap the last voiceover after it (the video then grows)', () => {
    const r = placeBookend('end', 3, 12, [{ startSec: 8, endSec: 11.5 }])
    expect(r.startSec).toBeCloseTo(11.65)
    expect(r.note).toMatch(/video grows to 14\.7 s/)
  })
  it('an intro and an outro placed one after the other do not overlap each other', () => {
    const intro = placeBookend('start', 2, 6, [{ startSec: 0, endSec: 5 }])
    const outro = placeBookend('end', 2, 6, [{ startSec: 0, endSec: 5 }, { startSec: intro.startSec, endSec: intro.startSec + 2 }])
    expect(outro.startSec).toBeGreaterThanOrEqual(intro.startSec + 2)
  })
})
