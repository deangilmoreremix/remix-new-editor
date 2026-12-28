import { describe, expect, it } from 'vitest'
import { libraryCompat, libraryCompatText } from '../libraryCompat'

describe('libraryCompat', () => {
  it('never reports an unlisted id as verified', () => {
    const c = libraryCompat('mg:definitely-not-in-the-sweep')
    expect(c.status).toBe('unchecked')
    expect(c.verified).toBe(false)
    expect(libraryCompatText(c)).toMatch(/Not checked/)
  })
  it('words a verified item with no warning', () => {
    expect(libraryCompatText({ status: 'verified', verified: true })).toBe('')
  })
  it('words fail and weak with the recorded reason', () => {
    expect(libraryCompatText({ status: 'fail', verified: false, note: 'x' })).toBe('Cannot be added: x')
    expect(libraryCompatText({ status: 'weak', verified: false, note: 'y' })).toBe('Check the downloaded video: y')
  })
})
