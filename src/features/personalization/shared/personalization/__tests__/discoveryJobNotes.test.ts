import { describe, expect, it } from 'vitest'
import { discoveryJobNote, jobFlagsFromStatus, NO_JOB_FLAGS } from '../discoveryJobNotes'

describe('discovery job notes', () => {
  it('reads the three flags only when the status says exactly true', () => {
    expect(jobFlagsFromStatus({ partialResults: true, checkpointAvailable: true, sharedCrawl: true })).toEqual({ partial: true, checkpoint: true, shared: true })
    expect(jobFlagsFromStatus({ partialResults: 'yes', checkpointAvailable: 1, sharedCrawl: null })).toEqual(NO_JOB_FLAGS)
    expect(jobFlagsFromStatus(undefined)).toEqual(NO_JOB_FLAGS)
    expect(jobFlagsFromStatus('nope')).toEqual(NO_JOB_FLAGS)
  })

  it('says nothing when the worker reported no flag', () => {
    expect(discoveryJobNote(NO_JOB_FLAGS)).toBeNull()
    expect(discoveryJobNote(null)).toBeNull()
  })

  it('explains each flag in plain words and combines them', () => {
    expect(discoveryJobNote({ partial: true, checkpoint: false, shared: false })).toMatch(/read so far/i)
    expect(discoveryJobNote({ partial: false, checkpoint: true, shared: false })).toMatch(/carry on from where it left off/i)
    const all = discoveryJobNote({ partial: true, checkpoint: true, shared: true }) as string
    expect(all).toMatch(/already reading this website/i)
    expect(all).toMatch(/read so far/i)
    expect(all).toMatch(/Progress is saved/i)
  })
})
