// @vitest-environment jsdom
import React, { act } from 'react'
import { describe, expect, it, vi, beforeAll, afterEach } from 'vitest'
import { createRoot } from 'react-dom/client'
import { BulkBatchPanel, viewOfBatch } from '../BulkBatchPanel'
import type { BatchRecord } from '../bulkBatchStore'

beforeAll(() => { (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true })

const item = (rowIndex: number, status: string, over: Record<string, unknown> = {}) => ({ id: `m1:${rowIndex}:16:9`, projectId: `m1:${rowIndex}`, rowIndex, aspect: '16:9', label: `Biz ${rowIndex + 1}`, status, progress: status === 'done' ? 1 : 0, attempts: 0, error: null, ...over })
const project = (rowIndex: number, over: Record<string, unknown> = {}) => ({ id: `m1:${rowIndex}`, rowIndex, label: `Biz ${rowIndex + 1}`, ready: true, issues: [], duplicateOf: null, savedId: `p${rowIndex}`, ...over })
const batch = (items: unknown[], projects: unknown[], over: Record<string, unknown> = {}) => ({ batchId: 'b1', createdAt: 1, updatedAt: 2, items, projects, bridge: { origin: 'https://s.test' }, ...over }) as unknown as BatchRecord

describe('viewOfBatch', () => {
  it('counts projects created apart from videos rendered, and shows rows that were never approved as not rendered yet', () => {
    const v = viewOfBatch(batch(
      [item(0, 'done', { delivery: { url: 'https://cdn.test/0.mp4' } }), item(1, 'queued'), item(2, 'queued', { approved: true }), item(3, 'failed', { error: 'logo' })],
      [0, 1, 2, 3].map((i) => project(i)), { renderAll: false },
    ))
    expect(v).toMatchObject({ projects: 4, rendered: 1, awaiting: 1, waiting: 1, failed: 1 })
    expect(v.rows.map((r) => r.state)).toEqual(['rendered', 'awaiting', 'waiting', 'failed'])
    expect(v.rows[0].videoUrl).toBe('https://cdn.test/0.mp4')
    expect(v.rows[0].projectId).toBe('p0')
  })

  it('with renderAll every queued row is just waiting', () => {
    const v = viewOfBatch(batch([item(0, 'queued'), item(1, 'queued')], [project(0), project(1)]))
    expect(v.awaiting).toBe(0)
    expect(v.waiting).toBe(2)
  })
})

describe('BulkBatchPanel', () => {
  const mounted: Array<{ root: ReturnType<typeof createRoot>; el: HTMLElement }> = []
  afterEach(() => { for (const { root, el } of mounted.splice(0)) { act(() => root.unmount()); el.remove() } })
  const mount = async (store: unknown, engine: unknown, onOpenProject = vi.fn()) => {
    const el = document.createElement('div'); document.body.appendChild(el)
    const root = createRoot(el); mounted.push({ root, el })
    await act(async () => { root.render(<BulkBatchPanel store={store as never} engine={engine as never} onOpenProject={onOpenProject} pollMs={100000} />) })
    await act(async () => { await new Promise((r) => setTimeout(r, 0)) })
    return { el, onOpenProject }
  }
  const storeOf = (b: BatchRecord) => ({ listBatches: async () => [{ batchId: b.batchId, updatedAt: 2, projects: b.projects.length }], loadBatch: async () => b })

  it('shows the history after a reload with separate counts, Open project and Open video links', async () => {
    const b = batch([item(0, 'done', { delivery: { url: 'https://cdn.test/0.mp4' } }), item(1, 'queued')], [project(0), project(1)], { renderAll: false })
    const { el, onOpenProject } = await mount(storeOf(b), null)
    expect(el.querySelector('[data-count="projects"]')?.textContent).toBe('2 projects created')
    expect(el.querySelector('[data-count="rendered"]')?.textContent).toBe('1 videos rendered')
    expect(el.querySelector('a[href="https://cdn.test/0.mp4"]')?.textContent).toBe('Open video')
    const open = [...el.querySelectorAll('button')].find((x) => x.textContent === 'Open project')!
    act(() => open.click())
    expect(onOpenProject).toHaveBeenCalledWith('p0')
  })

  it('Render next adopts a batch the host does not hold, then renders the asked rows', async () => {
    const b = batch([item(0, 'queued'), item(1, 'queued')], [project(0), project(1)], { renderAll: false })
    const engine = { adopt: vi.fn(async () => true), control: { has: vi.fn(() => false), cancel: vi.fn(), retry: vi.fn(), renderRows: vi.fn(() => ({ ok: true })) } }
    const { el } = await mount(storeOf(b), engine)
    const go = [...el.querySelectorAll('button')].find((x) => x.textContent === 'Render')
    expect(go).toBeTruthy()
    await act(async () => { go!.click() })
    expect(engine.adopt).toHaveBeenCalledWith('b1')
    expect(engine.control.renderRows).toHaveBeenCalledWith('b1', { next: 5 })
  })

  it('says in plain words that a batch cannot continue when the host could not re-open it (its master video was deleted), instead of a dead "rendering or waiting"', async () => {
    const b = batch([item(0, 'done'), item(1, 'queued'), item(2, 'queued')], [project(0), project(1), project(2)])
    const text = 'The saved video this batch was made from has been deleted, so its remaining videos cannot be rendered. The projects and videos already made are kept.'
    const engine = { adopt: vi.fn(async () => false), problem: vi.fn(() => text), control: { has: vi.fn(() => false), cancel: vi.fn(), retry: vi.fn(), renderRows: vi.fn(() => ({ ok: true })) } }
    const { el } = await mount(storeOf(b), engine)
    expect(el.querySelector('[data-batch-problem]')?.textContent).toBe(text)
    expect(el.textContent).toContain('2 cannot continue')
    expect(el.textContent).not.toContain('rendering or waiting')
  })

  it('a batch the host holds (or has no problem) keeps the usual "rendering or waiting" count', async () => {
    const b = batch([item(0, 'queued')], [project(0)])
    const engine = { adopt: vi.fn(async () => true), problem: vi.fn(() => null), control: { has: vi.fn(() => true), cancel: vi.fn(), retry: vi.fn(), renderRows: vi.fn(() => ({ ok: true })) } }
    const { el } = await mount(storeOf(b), engine)
    expect(el.querySelector('[data-batch-problem]')).toBeNull()
    expect(el.textContent).toContain('1 rendering or waiting')
  })

  const heldEngine = (over: Record<string, unknown> = {}) => ({ adopt: vi.fn(async () => true), problem: vi.fn(() => null), busy: vi.fn(() => false), running: vi.fn(() => false), queued: vi.fn(() => false), unqueue: vi.fn(), resume: vi.fn(async () => ({ ok: true })), control: { has: vi.fn(() => true), cancel: vi.fn(), retry: vi.fn(), renderRows: vi.fn(() => ({ ok: true })) }, ...over })
  const buttonText = (el: HTMLElement, t: string) => [...el.querySelectorAll('button')].find((x) => x.textContent?.startsWith(t))

  it('an unfinished batch that nothing is rendering has a Resume button, and pressing it asks the engine to resume that batch', async () => {
    const b = batch([item(0, 'done'), item(1, 'rendering'), item(2, 'queued')], [project(0), project(1), project(2)])
    const engine = heldEngine()
    const { el } = await mount(storeOf(b), engine)
    const resume = buttonText(el, 'Resume')
    expect(resume?.textContent).toBe('Resume (2 left)')
    await act(async () => { resume!.click() })
    expect(engine.resume).toHaveBeenCalledWith('b1')
  })

  it('an older unfinished batch is opened so its Resume button is in sight, not hidden in a collapsed section', async () => {
    const newest = { ...batch([item(0, 'rendering')], [project(0)], { batchId: 'b-new' }), updatedAt: 9 }
    const older = { ...batch([item(0, 'queued')], [project(0)], { batchId: 'b-old' }), updatedAt: 2 }
    const store = { listBatches: async () => [{ batchId: 'b-new', updatedAt: 9, projects: 1 }, { batchId: 'b-old', updatedAt: 2, projects: 1 }], loadBatch: async (id: string) => (id === 'b-new' ? newest : older) }
    const engine = heldEngine({ busy: vi.fn(() => true), running: vi.fn((id: string) => id === 'b-new') })
    const { el } = await mount(store, engine)
    const sections = [...el.querySelectorAll('details')]
    expect(sections.map((d) => d.open)).toEqual([true, true])
    expect(sections[1].querySelector('button[data-batch-resume]')).toBeTruthy()
  })

  it('shows a Waiting line (and a way to cancel waiting) for a batch lined up behind the one that renders, and no Resume for the one that renders', async () => {
    const waiting = batch([item(0, 'queued')], [project(0)], { batchId: 'b2' })
    const engine = heldEngine({ busy: vi.fn(() => true), queued: vi.fn((id: string) => id === 'b2') })
    const { el } = await mount(storeOf(waiting), engine)
    expect(el.querySelector('[data-batch-queued]')?.textContent).toContain('Waiting for the other batch')
    expect(buttonText(el, 'Resume')).toBeUndefined()
    await act(async () => { buttonText(el, 'Cancel waiting')!.click() })
    expect(engine.unqueue).toHaveBeenCalledWith('b2')
    const running = heldEngine({ busy: vi.fn(() => true), running: vi.fn(() => true) })
    const second = await mount(storeOf(batch([item(0, 'rendering')], [project(0)])), running)
    expect(buttonText(second.el, 'Resume')).toBeUndefined()
    expect(buttonText(second.el, 'Cancel')).toBeTruthy()
  })

  it('tells the person that Resume lines up behind the batch that is rendering', async () => {
    const engine = heldEngine({ busy: vi.fn(() => true) })
    const { el } = await mount(storeOf(batch([item(0, 'queued')], [project(0)])), engine)
    expect(el.querySelector('[data-batch-other-busy]')?.textContent).toContain('lines this one up behind it')
    expect(buttonText(el, 'Resume')).toBeTruthy()
  })

  it('an older batch (no renderAll) offers Render next for its unrendered rows, like a new batch', async () => {
    const b = batch([item(0, 'done'), item(1, 'queued'), item(2, 'queued')], [project(0), project(1), project(2)], { batchId: 'b-old1' })
    expect(viewOfBatch(b).legacy).toBe(true)
    const engine = heldEngine()
    const { el } = await mount(storeOf(b), engine)
    const go = [...el.querySelectorAll('button')].find((x) => x.textContent === 'Render' && x.parentElement?.querySelector('input'))
    expect(go).toBeTruthy()
    await act(async () => { go!.click() })
    expect(engine.control.renderRows).toHaveBeenCalledWith('b-old1', { next: 5 })
  })

  it('a new batch where everything was approved (renderAll) does not offer Render next', async () => {
    const b = batch([item(0, 'queued'), item(1, 'queued')], [project(0), project(1)], { renderAll: true })
    const { el } = await mount(storeOf(b), heldEngine())
    expect(el.querySelector('input[aria-label="How many videos to render next"]')).toBeNull()
  })

  it('shows nothing when there is no stored batch', async () => {
    const { el } = await mount({ listBatches: async () => [], loadBatch: async () => null }, null)
    expect(el.querySelector('[data-bulk-batch-panel]')).toBeNull()
  })
})
