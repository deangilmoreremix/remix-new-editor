import { describe, expect, it } from 'vitest'
import { afterFrameInVideo, createPreviewSyncState, syncPreviewFrame } from '../BeforeAfterPreview'

// A fake player: its current frame, and a record of the frames it was told to seek to.
const player = (start = 0) => {
  const p = { frame: start, seeks: [] as number[], getCurrentFrame: () => p.frame, seekTo: (f: number) => { p.seeks.push(f); p.frame = f } }
  return p
}
const refs = (before: ReturnType<typeof player>, after: ReturnType<typeof player>) =>
  ({ before: { current: before }, after: { current: after } }) as unknown as Parameters<typeof syncPreviewFrame>[2]

describe('syncPreviewFrame across a library intro', () => {
  const timeline = { afterOffset: 90, beforeFrames: 300 }

  it('without an intro, mirrors the same frame both ways (unchanged behaviour)', () => {
    const before = player(0); const after = player(0)
    syncPreviewFrame('before', 120, refs(before, after), createPreviewSyncState())
    expect(after.seeks).toEqual([120])
    syncPreviewFrame('after', 200, refs(before, after), createPreviewSyncState())
    expect(before.seeks).toEqual([200])
  })

  it('seeking Before to frame 30 puts After on frame 120, the same moment of the footage', () => {
    const before = player(30); const after = player(0)
    syncPreviewFrame('before', 30, refs(before, after), createPreviewSyncState(), undefined, timeline)
    expect(after.seeks).toEqual([120])
  })

  it('seeking After to frame 120 puts Before on frame 30, not 120', () => {
    const before = player(0); const after = player(120)
    syncPreviewFrame('after', 120, refs(before, after), createPreviewSyncState(), undefined, timeline)
    expect(before.seeks).toEqual([30])
  })

  it('inside After\'s intro, Before rests on its first frame; inside the outro, on its last', () => {
    const before = player(50); const after = player(40)
    syncPreviewFrame('after', 40, refs(before, after), createPreviewSyncState(), undefined, timeline)
    expect(before.seeks).toEqual([0])
    const b2 = player(0); const a2 = player(500)
    syncPreviewFrame('after', 500, refs(b2, a2), createPreviewSyncState(), undefined, timeline)
    expect(b2.seeks).toEqual([299])
  })

  it('does not bounce: after mirroring, the echo from the other player is ignored', () => {
    const before = player(30); const after = player(0)
    let state = syncPreviewFrame('before', 30, refs(before, after), createPreviewSyncState(), undefined, timeline)
    state = syncPreviewFrame('after', 120, refs(before, after), state, undefined, timeline)
    expect(before.seeks).toEqual([])
  })
})

describe('afterFrameInVideo (After is authoritative during library-only scenes)', () => {
  const t = { afterOffset: 90, beforeFrames: 300 }
  it('is false inside the intro and the outro, true on the footage', () => {
    expect(afterFrameInVideo(0, t)).toBe(false)
    expect(afterFrameInVideo(89, t)).toBe(false)
    expect(afterFrameInVideo(90, t)).toBe(true)
    expect(afterFrameInVideo(389, t)).toBe(true)
    expect(afterFrameInVideo(390, t)).toBe(false)
  })
  it('is always true when there is no library animation', () => {
    for (const f of [0, 150, 299]) expect(afterFrameInVideo(f, { afterOffset: 0, beforeFrames: 300 })).toBe(true)
  })
})
