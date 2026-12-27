// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest'
import { restoreCardVideo } from './practiceMount.jsx'

const pausedVideo = () => {
  const v = document.createElement('video')
  v.dataset.pzPaused = '1'
  v.play = vi.fn(() => Promise.resolve())
  return v
}

describe('restoreCardVideo', () => {
  it('restarts a card video the studio had paused', () => {
    const v = pausedVideo()
    restoreCardVideo(v)
    expect(v.play).toHaveBeenCalledTimes(1)
    expect(v.dataset.pzPaused).toBeUndefined()
  })

  it('leaves it paused after a hand-off, but clears the marker', () => {
    const v = pausedVideo()
    restoreCardVideo(v, false)
    expect(v.play).not.toHaveBeenCalled()
    expect(v.dataset.pzPaused).toBeUndefined()
  })

  it('does nothing for a video the studio never paused', () => {
    const v = document.createElement('video')
    v.play = vi.fn(() => Promise.resolve())
    restoreCardVideo(v)
    expect(v.play).not.toHaveBeenCalled()
  })
})
