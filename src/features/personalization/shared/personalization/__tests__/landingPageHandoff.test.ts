import { describe, expect, it } from 'vitest'
import { landingPageVideo } from '../landingPageHandoff'

describe('landingPageVideo', () => {
  it('uses the video link when it is https', () => {
    expect(landingPageVideo('https://cdn.test/v.mp4', 'https://cdn.test/u.mp4')).toBe('https://cdn.test/v.mp4')
  })
  it('falls back to the uploaded copy when the video is a blob: link', () => {
    expect(landingPageVideo('blob:http://x/123', 'https://cdn.test/u.mp4')).toBe('https://cdn.test/u.mp4')
  })
  it('is null when nothing other people can open exists', () => {
    expect(landingPageVideo('blob:http://x/123', null)).toBeNull()
    expect(landingPageVideo('http://cdn.test/v.mp4', undefined)).toBeNull()
    expect(landingPageVideo(undefined, 'javascript:alert(1)')).toBeNull()
  })
})
