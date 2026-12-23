import { describe, it, expect } from 'vitest'
import { sanitizeProject, sanitizeVideoFrame, defaultBackground, type DesignProject } from '../model'

const good = { name: 'intro.mp4', url: 'https://cdn.example.com/intro.mp4', time: 12.345, duration: 48.2, width: 1920, height: 1080, as: 'picture' as const }
const project = (videoFrame?: unknown): unknown => ({ version: 1, width: 1280, height: 720, background: defaultBackground(), layers: [], ...(videoFrame === undefined ? {} : { videoFrame }) })

describe('the video moment kept with a design', () => {
  it('keeps a good reference, rounding the times', () => {
    expect(sanitizeVideoFrame(good)).toEqual({ ...good, time: 12.35 })
  })
  it('drops a blob or data address, which ends with the page, but keeps the rest', () => {
    const r = sanitizeVideoFrame({ ...good, url: 'blob:https://app.example/abc' })
    expect(r).not.toBeNull(); expect(r && 'url' in r).toBe(false)
    expect(sanitizeVideoFrame({ ...good, url: 'data:video/mp4;base64,AAAA' })?.url).toBeUndefined()
    expect(sanitizeVideoFrame({ ...good, url: 'http://plain.example/v.mp4' })?.url).toBeUndefined()
  })
  it('rejects a wrong shape instead of inventing one', () => {
    for (const bad of [null, 'x', {}, { ...good, name: '' }, { ...good, name: '   ' }, { ...good, time: -1 }, { ...good, time: NaN }, { ...good, duration: 0 }, { ...good, as: 'logo' }]) expect(sanitizeVideoFrame(bad)).toBeNull()
  })
  it('does not keep a path from the person\'s computer as a name beyond the length limit', () => {
    expect(sanitizeVideoFrame({ ...good, name: 'a'.repeat(500) })?.name.length).toBe(200)
  })
  it('survives a save and reopen (the project is saved as JSON)', () => {
    const saved = JSON.parse(JSON.stringify(sanitizeProject(project(good)) as DesignProject))
    expect(sanitizeProject(saved)?.videoFrame).toEqual({ ...good, time: 12.35 })
  })
  it('a design saved before this existed still opens, with no video moment', () => {
    expect(sanitizeProject(project())?.videoFrame).toBeUndefined()
  })
  it('a damaged reference does not stop the design opening', () => {
    const p = sanitizeProject(project({ name: 5, time: 'soon' }))
    expect(p).not.toBeNull(); expect(p?.videoFrame).toBeUndefined()
  })
})
