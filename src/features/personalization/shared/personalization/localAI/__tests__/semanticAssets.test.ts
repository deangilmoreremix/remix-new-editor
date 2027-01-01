import { describe, expect, it } from 'vitest'
import { rankByMeaning, type MeaningDeps } from '../alignment/semanticAssets'

const frame = (v: number) => ({ width: 1, height: 1, data: new Uint8ClampedArray([v, 0, 0, 255]) })
const items = [
  { id: 'white', label: 'Teeth Whitening', imageUrl: 'https://x.test/w.png' },
  { id: 'root', label: 'Root Canal', imageUrl: 'https://x.test/r.png' },
]
const deps = (cos: Record<string, number>, bad: string[] = []): MeaningDeps => ({
  loadFrame: async (u) => { if (bad.includes(u)) throw new Error('blocked'); return frame(u.includes('w.png') ? 1 : 2) },
  score: async (frames) => frames.map((f) => (f.data[0] === 1 ? cos.white : cos.root)),
})

describe('rankByMeaning', () => {
  it('uses the pictures when the model is allowed and ranks the closest first', async () => {
    const r = await rankByMeaning('Brighten your smile', items, { pictures: true, deps: deps({ white: 0.31, root: 0.19 }) })
    expect(r.method).toBe('picture')
    expect(r.best?.id).toBe('white')
    expect(r.rows.map((x) => x.id)).toEqual(['white', 'root'])
    expect(r.rows[0].band).toBe('strong')
  })
  it('reports no match when every picture is weak, and a tie when two are equal', async () => {
    const weak = await rankByMeaning('Skiers on a mountain', items, { pictures: true, deps: deps({ white: 0.12, root: 0.1 }) })
    expect(weak.best).toBeNull(); expect(weak.reason).toMatch(/No picture looks like/)
    const tie = await rankByMeaning('A line', items, { pictures: true, deps: deps({ white: 0.3, root: 0.298 }) })
    expect(tie.best).toBeNull(); expect(tie.reason).toMatch(/equally well/)
  })
  it('compares by name when the model is not agreed to', async () => {
    const r = await rankByMeaning('Your whitening visit', items, { pictures: false })
    expect(r.method).toBe('words'); expect(r.best?.id).toBe('white')
  })
  it('falls back to the name for a picture the browser may not read, and says so', async () => {
    const r = await rankByMeaning('Your whitening visit', items, { pictures: true, deps: deps({ white: 0.3, root: 0.2 }, ['https://x.test/w.png']) })
    expect(r.method).toBe('picture'); expect(r.unreadable).toEqual(['Teeth Whitening'])
    expect(r.rows.find((x) => x.id === 'white')?.method).toBe('words')
    const all = await rankByMeaning('Your whitening visit', items, { pictures: true, deps: deps({}, ['https://x.test/w.png', 'https://x.test/r.png']) })
    expect(all.method).toBe('words'); expect(all.reason).toMatch(/could not be read/)
  })
  it('handles an empty sentence and an empty list', async () => {
    expect((await rankByMeaning('  ', items, { pictures: false })).method).toBe('none')
    expect((await rankByMeaning('x', [], { pictures: false })).method).toBe('none')
  })
})
