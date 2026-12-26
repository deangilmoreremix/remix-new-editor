import { describe, expect, it } from 'vitest'
import { fetchWebsiteVideo, isWebsiteVideoUrl, websiteVideoName, WebsiteVideoError } from '../websiteVideo'

const reply = (body: BlobPart, headers: Record<string, string>, status = 200) => async () => new Response(body, { status, headers })

describe('fetchWebsiteVideo', () => {
  it('returns the file and a readable name when the site allows it', async () => {
    const r = await fetchWebsiteVideo('https://a.test/media/tour%20one.mp4', { fetchImpl: reply('x'.repeat(10), { 'content-type': 'video/mp4' }) as never })
    expect(r.blob.size).toBe(10)
    expect(r.title).toBe('tour one.mp4')
  })
  it('says plainly when the site does not allow other pages to download it', async () => {
    const f = (async () => { throw new TypeError('Failed to fetch') }) as never
    await expect(fetchWebsiteVideo('https://a.test/t.mp4', { fetchImpl: f })).rejects.toMatchObject({ code: 'blocked' })
  })
  it('refuses a page that is not a video, an empty file, and a file over the limit', async () => {
    await expect(fetchWebsiteVideo('https://a.test/t.mp4', { fetchImpl: reply('<html>', { 'content-type': 'text/html' }) as never })).rejects.toMatchObject({ code: 'not-video' })
    await expect(fetchWebsiteVideo('https://a.test/t.mp4', { fetchImpl: reply('', { 'content-type': 'video/mp4' }) as never })).rejects.toMatchObject({ code: 'not-video' })
    await expect(fetchWebsiteVideo('https://a.test/t.mp4', { maxBytes: 5, fetchImpl: reply('x'.repeat(9), { 'content-type': 'video/mp4' }) as never })).rejects.toBeInstanceOf(WebsiteVideoError)
  })
  it('only opens web addresses', async () => {
    expect(isWebsiteVideoUrl('javascript:alert(1)')).toBe(false)
    expect(isWebsiteVideoUrl('https://a.test/x.mp4')).toBe(true)
    await expect(fetchWebsiteVideo('file:///etc/passwd')).rejects.toMatchObject({ code: 'bad-url' })
    expect(websiteVideoName('not a url')).toBe('Website video')
  })
})
