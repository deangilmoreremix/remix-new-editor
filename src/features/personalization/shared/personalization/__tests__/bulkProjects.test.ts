import { describe, expect, it, vi } from 'vitest'
import { bulkProjectUrl, createSaveBulkProjects, readOpenBulkProject } from '../bulkProjects'
import { FACTORY_ORIGIN_STUDIO } from '../../../../../../services/postmill/host-agent-tools/src/factoryProjectRow'

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const project = (rowIndex: number, name = `Biz ${rowIndex + 1}`) => ({
  id: `m1:${rowIndex}`, idempotencyKey: `key-${rowIndex}`, rowIndex, label: name,
  inputProps: { brand: { businessName: name, headline: `${name} headline`, offer: '', cta: 'Call', phone: '', website: '', logoUrl: null, productUrl: null, serviceUrl: null },
    settings: { layout: 'standard', layers: [], brandColors: { primary: '#111111', accent: '#222222', text: '#ffffff' }, aspectRatio: '16:9', width: 1920, height: 1080, fps: 30, durationInFrames: 150, showEndCard: false },
    videoUrl: 'https://cdn.example.com/master.mp4', isImageSource: false, audioUrl: null },
})

/** An in-memory stand-in for /api/personalization/project (GET ?list&sourceId, POST {project}). */
function fakeRoute(opts: { failRow?: number; status?: number } = {}) {
  const saved = new Map<string, { id: string; source: { id: string; originStudio: string } }>()
  const calls: string[] = []
  let live = 0; let peak = 0
  const fetchImpl = vi.fn(async (url: string, init?: { method?: string; body?: string }) => {
    calls.push(`${init?.method ?? 'GET'} ${url}`)
    live++; peak = Math.max(peak, live)
    await new Promise((r) => setTimeout(r, 1))
    live--
    if (!init || init.method === undefined || init.method === 'GET') {
      const sourceId = new URL(url, 'https://x.test').searchParams.get('sourceId')
      return new Response(JSON.stringify({ projects: [...saved.values()].filter((p) => p.source.id === sourceId) }), { status: 200 })
    }
    const body = JSON.parse(init.body ?? '{}') as { project: { source: { id: string }; originStudio?: string; label?: string } }
    if (opts.status) return new Response('{}', { status: opts.status })
    if (opts.failRow !== undefined && body.project.source.id === `bulk:m1:${opts.failRow}`) return new Response('{}', { status: 500 })
    const id = uuid(saved.size + 1)
    saved.set(id, { id, source: { ...body.project.source, originStudio: FACTORY_ORIGIN_STUDIO } })
    return new Response(JSON.stringify({ project: { id } }), { status: 200 })
  })
  return { fetchImpl: fetchImpl as unknown as typeof fetch, saved, calls, peak: () => peak }
}

const ctx = (n: number, signal = new AbortController().signal) => ({ batchId: 'b1', masterId: 'm1', projects: Array.from({ length: n }, (_, i) => project(i)), signal, onSaved: vi.fn() })

describe('bulkProjects', () => {
  it('builds an https deep link and reads it back; refuses anything else', () => {
    expect(bulkProjectUrl('https://smartvid.app', uuid(7))).toBe(`https://smartvid.app/social?openBulkProject=${uuid(7)}`)
    expect(bulkProjectUrl('http://smartvid.app', uuid(7))).toBeNull()
    expect(readOpenBulkProject(`?openBulkProject=${uuid(7)}`)).toBe(uuid(7))
    expect(readOpenBulkProject('?openBulkProject=../../x')).toBeNull()
    expect(readOpenBulkProject('')).toBeNull()
  })

  it('saves one project per row, boundedly in parallel, and reports each', async () => {
    const route = fakeRoute()
    const save = createSaveBulkProjects({ fetchImpl: route.fetchImpl, origin: () => 'https://smartvid.app', concurrency: 3 })
    const c = ctx(10)
    const out = await save(c)
    expect(out).toHaveLength(10)
    expect(out.every((r) => r.projectId && r.projectUrl?.startsWith('https://smartvid.app/social?openBulkProject='))).toBe(true)
    expect(route.saved.size).toBe(10)
    expect(route.peak()).toBeLessThanOrEqual(3)
    expect(c.onSaved).toHaveBeenCalledTimes(10)
  })

  it('is idempotent: running the same batch again creates no duplicate project', async () => {
    const route = fakeRoute()
    const save = createSaveBulkProjects({ fetchImpl: route.fetchImpl, origin: () => 'https://smartvid.app' })
    const a = await save(ctx(4))
    const b = await save(ctx(4))
    expect(route.saved.size).toBe(4)
    expect(b.map((r) => r.projectId)).toEqual(a.map((r) => r.projectId))
  })

  it('a row that cannot be saved is reported and does not stop the others', async () => {
    const route = fakeRoute({ failRow: 1 })
    const out = await createSaveBulkProjects({ fetchImpl: route.fetchImpl, origin: () => 'https://smartvid.app' })(ctx(3))
    expect(out.map((r) => !!r.projectId)).toEqual([true, false, true])
    expect(out[1].error).toBeTruthy()
  })

  it('says to sign in when the route answers 401', async () => {
    const out = await createSaveBulkProjects({ fetchImpl: fakeRoute({ status: 401 }).fetchImpl, origin: () => 'https://smartvid.app' })(ctx(1))
    expect(out[0].projectId).toBeNull()
    expect(out[0].error).toMatch(/sign in/i)
  })

  it('stops starting new saves once cancelled', async () => {
    const ac = new AbortController()
    const route = fakeRoute()
    ac.abort()
    const out = await createSaveBulkProjects({ fetchImpl: route.fetchImpl, origin: () => 'https://smartvid.app' })(ctx(5, ac.signal))
    expect(route.saved.size).toBe(0)
    expect(out.filter((r) => r.projectId)).toHaveLength(0)
  })
})
