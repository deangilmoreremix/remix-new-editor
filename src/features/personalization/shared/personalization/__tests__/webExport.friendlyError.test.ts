import { describe, expect, it } from 'vitest'
import { friendlyRenderError } from '../webExport'

describe('friendlyRenderError', () => {
  it('replaces the browsers\' bare fetch failures with a plain-language message', () => {
    for (const m of ['Failed to fetch', 'Load failed', 'NetworkError when attempting to fetch resource.']) {
      expect(friendlyRenderError(new TypeError(m))).toMatch(/couldn't read this video/)
    }
  })
  it('keeps every other message, and has a default', () => {
    expect(friendlyRenderError(new Error('Encoder crashed'))).toBe('Encoder crashed')
    expect(friendlyRenderError('x')).toBe('The in-browser render failed.')
  })
  it('explains a video the browser cannot decode, in plain language', () => {
    for (const m of ['Input has an unsupported or unrecognizable format.', 'No video track found for blob:http://x/1']) {
      expect(friendlyRenderError(new Error(m))).toMatch(/can't read this video/)
    }
  })
  it('explains a renderer timeout, and hides stack traces', () => {
    expect(friendlyRenderError(new Error('A delayRender() "Loading <Video>" was called but not cleared after 28000ms'))).toMatch(/took too long to load/)
    expect(friendlyRenderError(new Error('Something broke\n    at foo (http://x/y.js:1:2)'))).toBe('The video could not be rendered in this browser. Try again, or choose a different video.')
  })
})
