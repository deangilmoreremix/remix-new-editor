import { describe, it, expect } from 'vitest'
import { clearOfVoiceovers } from '../speechModes.js'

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
