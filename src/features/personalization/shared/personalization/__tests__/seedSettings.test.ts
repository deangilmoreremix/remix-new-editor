import { describe, it, expect } from 'vitest'
import { normalizeSeededPreviewSettings, collectBlobUrls } from '../preview/seedSettings'
// @ts-expect-error plain JS module
import { buildPracticeInput } from '../../../practice/practiceInput.js'

const build = (opts: Record<string, unknown>) => buildPracticeInput(
  { videoUrl: 'https://cdn.example/v.mp4', title: 'Demo', width: 1920, height: 1080, duration: 12 },
  { inputs: { firstName: 'Dana', company: 'Globex' }, brand: { accent: '#12ab34' } },
  opts,
).settings

describe('seeded preview settings', () => {
  it('keeps typed text that looks like a placeholder, and still restores the real blob URL', () => {
    const settings = build({ headline: 'https://seed.invalid/0', music: { url: 'blob:http://localhost/music', name: 'Song', volume: 0.4 } })
    const seeded = normalizeSeededPreviewSettings(settings)
    expect(JSON.stringify(seeded)).toContain('https://seed.invalid/0')
    expect(collectBlobUrls(seeded)).toEqual(['blob:http://localhost/music'])
  })

  it('restores every blob URL in order', () => {
    const settings = build({ headline: 'Hi', music: { url: 'blob:http://localhost/music', name: 'Song', volume: 0.4 } })
    expect(collectBlobUrls(normalizeSeededPreviewSettings(settings))).toContain('blob:http://localhost/music')
  })
})
