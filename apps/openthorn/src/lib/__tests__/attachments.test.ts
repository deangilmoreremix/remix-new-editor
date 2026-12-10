// @vitest-environment node
import JSZip from 'jszip'
import { describe, expect, it } from 'vitest'
import { stripImagesFromHistory, type LlmMessage } from '../agent'
import {
  LIMITS,
  composeWithAttachments,
  fitWithin,
  fitsTotals,
  kindOf,
  modelReadsImages,
  prepareFile,
  type PreparedFile,
} from '../attachments'

const prepared = (over: Partial<PreparedFile> & { name: string }): PreparedFile => ({
  kind: 'text',
  texts: [],
  images: [],
  cost: 0,
  ...over,
})

describe('kindOf', () => {
  it('knows every type the prompt box offers', () => {
    expect(kindOf('notes.MD')).toBe('text')
    expect(kindOf('app.tsx')).toBe('text')
    expect(kindOf('spec.pdf')).toBe('pdf')
    expect(kindOf('site.zip')).toBe('zip')
    expect(kindOf('shot.PNG')).toBe('image')
    expect(kindOf('photo.jpeg')).toBe('image')
    expect(kindOf('anim.webp')).toBe('image')
  })
  it('refuses anything else', () => {
    expect(kindOf('movie.mp4')).toBeNull()
    expect(kindOf('logo.svg')).toBeNull()
    expect(kindOf('noextension')).toBeNull()
  })
})

describe('modelReadsImages', () => {
  it('allows the providers whose models read pictures', () => {
    for (const provider_id of ['openai', 'anthropic', 'google']) {
      expect(modelReadsImages({ provider_id, model_id: 'any' })).toBe(true)
    }
  })
  it('allows only the vision model of DeepSeek', () => {
    expect(modelReadsImages({ provider_id: 'deepseek', model_id: 'deepseek-v4-flash-vision-exp' })).toBe(true)
    expect(modelReadsImages({ provider_id: 'deepseek', model_id: 'deepseek-v4-pro' })).toBe(false)
  })
  it('refuses unknown providers and no model', () => {
    expect(modelReadsImages({ provider_id: 'ollama', model_id: 'llama' })).toBe(false)
    expect(modelReadsImages(null)).toBe(false)
  })
})

describe('fitWithin', () => {
  it('leaves a small picture alone', () => {
    expect(fitWithin(800, 600, 1600)).toEqual({ width: 800, height: 600 })
  })
  it('shrinks the longest side to the limit and keeps the shape', () => {
    expect(fitWithin(3200, 1600, 1600)).toEqual({ width: 1600, height: 800 })
    expect(fitWithin(1000, 4000, 1600)).toEqual({ width: 400, height: 1600 })
  })
  it('never returns a zero side', () => {
    expect(fitWithin(10000, 1, 1600).height).toBe(1)
  })
})

describe('prepareFile', () => {
  it('reads a text file', async () => {
    const r = await prepareFile(new File(['hello'], 'a.txt'))
    expect(r.ok && r.file.texts).toEqual([{ name: 'a.txt', text: 'hello' }])
  })
  it('refuses a text file over the limit and says why', async () => {
    const r = await prepareFile(new File(['x'.repeat(LIMITS.textFileBytes + 1)], 'big.txt'))
    expect(r).toEqual({ ok: false, reason: expect.stringContaining('big.txt is over') })
  })
  it('refuses a type it cannot send and names the allowed ones', async () => {
    const r = await prepareFile(new File(['x'], 'clip.mp4'))
    expect(r).toEqual({ ok: false, reason: expect.stringContaining('text, code, PDF, zip or a picture') })
  })

  it('opens a zip and keeps the text files, skipping the rest', async () => {
    const zip = new JSZip()
    zip.file('src/App.tsx', 'export const App = () => null')
    zip.file('README.md', '# hi')
    zip.file('logo.png', 'not text')
    zip.file('__MACOSX/._README.md', 'junk')
    zip.file('node_modules/x/index.js', 'junk')
    zip.file('.env', 'SECRET=1')
    const bytes = await zip.generateAsync({ type: 'uint8array' })
    const r = await prepareFile(new File([bytes], 'site.zip'))
    expect(r.ok).toBe(true)
    if (!r.ok) return
    expect(r.file.texts.map((t) => t.name).sort()).toEqual(['site.zip/README.md', 'site.zip/src/App.tsx'])
    expect(r.file.note).toContain('1 file skipped')
  })
  it('refuses a zip with nothing readable in it', async () => {
    const zip = new JSZip()
    zip.file('logo.png', 'x')
    const bytes = await zip.generateAsync({ type: 'uint8array' })
    const r = await prepareFile(new File([bytes], 'only-images.zip'))
    expect(r).toEqual({ ok: false, reason: expect.stringContaining('no text or code files') })
  })
  it('refuses a file that is not really a zip', async () => {
    const r = await prepareFile(new File(['not a zip'], 'broken.zip'))
    expect(r).toEqual({ ok: false, reason: expect.stringContaining('could not be opened as a zip') })
  })
})

describe('fitsTotals', () => {
  it('accepts a file that fits', () => {
    expect(fitsTotals([], prepared({ name: 'a.txt', texts: [{ name: 'a.txt', text: 'x' }] }))).toBeNull()
  })
  it('refuses text over the total', () => {
    const big = prepared({ name: 'a.txt', texts: [{ name: 'a.txt', text: 'x'.repeat(LIMITS.textTotalChars) }] })
    expect(fitsTotals([big], prepared({ name: 'b.txt', texts: [{ name: 'b.txt', text: 'y' }] }))).toContain('b.txt')
  })
  it('refuses a fifth picture', () => {
    const pic = (n: string) => prepared({ name: n, kind: 'image', images: [{ name: n, mediaType: 'image/jpeg', base64: 'AAAA' }] })
    const four = ['1', '2', '3', '4'].map(pic)
    expect(fitsTotals(four, pic('5'))).toContain(`at most ${LIMITS.imageCount}`)
  })
  it('refuses pictures over the size total', () => {
    const heavy = prepared({ name: 'h.jpg', kind: 'image', images: [{ name: 'h.jpg', mediaType: 'image/jpeg', base64: 'A'.repeat(LIMITS.imageTotalChars) }] })
    const more = prepared({ name: 'm.jpg', kind: 'image', images: [{ name: 'm.jpg', mediaType: 'image/jpeg', base64: 'AAAA' }] })
    expect(fitsTotals([heavy], more)).toContain('m.jpg')
  })
})

describe('composeWithAttachments', () => {
  it('returns the prompt unchanged when nothing is attached', () => {
    expect(composeWithAttachments('Build a site', [])).toEqual({ prompt: 'Build a site' })
  })
  it('appends text and names the pictures, and shows only names in the chat', () => {
    const text = prepared({ name: 'brief.txt', texts: [{ name: 'brief.txt', text: 'Use blue.' }] })
    const pic = prepared({ name: 'shot.png', kind: 'image', images: [{ name: 'shot.png', mediaType: 'image/jpeg', base64: 'QUJD' }] })
    const out = composeWithAttachments('Build a site', [text, pic])
    expect(out.prompt).toContain('Build a site')
    expect(out.prompt).toContain('--- brief.txt ---\nUse blue.')
    expect(out.prompt).toContain('Attached pictures (shown to you as images): shot.png')
    expect(out.attachments?.images).toHaveLength(1)
    expect(out.attachments?.displayPrompt).toBe('Build a site\n\nAttached: brief.txt, shot.png')
    expect(out.attachments?.displayPrompt).not.toContain('Use blue.')
  })
})

describe('stripImagesFromHistory', () => {
  it('replaces picture data with a note so it is not stored', () => {
    const history: LlmMessage[] = [
      { role: 'user', content: [{ type: 'text', text: 'hi' }, { type: 'image', image: { base64: 'QUJD', mediaType: 'image/jpeg' } }] },
      { role: 'assistant', content: 'ok' },
    ]
    const out = stripImagesFromHistory(history)
    expect(JSON.stringify(out)).not.toContain('QUJD')
    expect(JSON.stringify(out)).toContain('attached picture')
    expect(out[1]).toEqual(history[1])
  })
  it('returns the same history when there are no pictures', () => {
    const history: LlmMessage[] = [{ role: 'user', content: 'hi' }]
    expect(stripImagesFromHistory(history)).toBe(history)
  })
})
