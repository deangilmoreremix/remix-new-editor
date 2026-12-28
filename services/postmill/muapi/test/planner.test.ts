import { describe, expect, it } from 'vitest'
import { planGeneration, jobIdFor } from '../src/planner'
import { IMG, MODELS } from './helpers'

const rows = ['r1', 'r2', 'r3']
const t2i = { model: MODELS.t2i, prompt: 'a shared hero image' }

describe('free mode', () => {
  it('plans zero jobs and ignores generation requests', () => {
    const p = planGeneration({ tenantId: 't1', mode: 'free', rowKeys: rows, shared: t2i })
    expect(p.jobs).toHaveLength(0)
    expect(p.rowAssignments).toHaveLength(0)
    expect(p.cost).toEqual({ status: 'known', totalUsd: 0, perJob: [] })
    expect(p.blockers).toEqual([])
    expect(p.warnings.join(' ')).toMatch(/Free mode ignores/)
  })
})

describe('hybrid mode', () => {
  it('generates the shared asset once and references it from every row', () => {
    const p = planGeneration({ tenantId: 't1', mode: 'hybrid', rowKeys: rows, shared: t2i })
    expect(p.blockers).toEqual([])
    expect(p.jobs).toHaveLength(1)
    expect(p.jobs[0].rowKeys).toEqual(rows)
    expect(p.rowAssignments).toEqual(rows.map((rowKey) => ({ rowKey, jobId: p.jobs[0].jobId })))
  })
  it('needs a shared request, and blocks an invalid one with a clear reason', () => {
    expect(planGeneration({ tenantId: 't1', mode: 'hybrid', rowKeys: rows }).blockers[0]).toMatch(/one shared generation request/)
    const bad = planGeneration({ tenantId: 't1', mode: 'hybrid', rowKeys: rows, shared: { model: 'nope', prompt: 'x' } })
    expect(bad.jobs).toHaveLength(0)
    expect(bad.blockers[0]).toMatch(/Shared asset: Unknown model/)
  })
})

describe('full mode', () => {
  const perRow = (rk: string) => ({ model: MODELS.t2i, prompt: `hero for ${rk}` })
  it('plans one job per row', () => {
    const p = planGeneration({ tenantId: 't1', mode: 'full', rowKeys: rows, perRow })
    expect(p.jobs).toHaveLength(3)
    expect(new Set(p.jobs.map((j) => j.jobId)).size).toBe(3)
    expect(p.rowAssignments.map((r) => r.rowKey)).toEqual(rows)
  })
  it('collapses identical per-row requests into one job', () => {
    const p = planGeneration({ tenantId: 't1', mode: 'full', rowKeys: rows, perRow: () => t2i })
    expect(p.jobs).toHaveLength(1)
    expect(p.jobs[0].rowKeys).toEqual(rows)
  })
  it('enforces job and spend caps as blockers (never truncating)', () => {
    const p = planGeneration({ tenantId: 't1', mode: 'full', rowKeys: rows, perRow, caps: { maxJobs: 2 } })
    expect(p.jobs).toHaveLength(3)
    expect(p.blockers.join(' ')).toMatch(/needs 3 generation jobs; the cap is 2/)
    const priced = planGeneration({
      tenantId: 't1',
      mode: 'full',
      rowKeys: rows,
      perRow: (rk) => ({ model: MODELS.i2vPriced, prompt: rk, imageUrls: [IMG], durationSeconds: 8 }),
      caps: { maxSpendUsd: 0.5 },
    })
    expect(priced.jobs).toHaveLength(3) // identical image/duration, different prompts
    expect(priced.cost).toMatchObject({ status: 'known', totalUsd: 0.9 })
    expect(priced.blockers.join(' ')).toMatch(/exceeds the cap/)
    const unknown = planGeneration({ tenantId: 't1', mode: 'full', rowKeys: rows, perRow, caps: { maxSpendUsd: 5 } })
    expect(unknown.cost.status).toBe('unknown')
    expect(unknown.blockers.join(' ')).toMatch(/price is unknown/)
  })
  it('reports which row has an invalid request', () => {
    const p = planGeneration({ tenantId: 't1', mode: 'full', rowKeys: rows, perRow: (rk) => (rk === 'r2' ? { model: MODELS.t2i } : t2i) })
    expect(p.blockers.join(' ')).toMatch(/Row r2: A prompt is required/)
  })
  it('rejects duplicate row keys', () => {
    expect(planGeneration({ tenantId: 't1', mode: 'full', rowKeys: ['a', 'a'], perRow }).blockers[0]).toMatch(/unique/)
  })
})

describe('fingerprints, jobIds and planHash', () => {
  const plan = (tenantId: string, prompt = 'same') => planGeneration({ tenantId, mode: 'hybrid', rowKeys: rows, shared: { model: MODELS.t2i, prompt } })
  it('same plan fingerprint => same jobId, scoped to the tenant', () => {
    const a1 = plan('tenant-a')
    const a2 = plan('tenant-a')
    const b = plan('tenant-b')
    expect(a1.jobs[0].fingerprint).toBe(a2.jobs[0].fingerprint)
    expect(a1.jobs[0].jobId).toBe(a2.jobs[0].jobId)
    expect(a1.jobs[0].fingerprint).toBe(b.jobs[0].fingerprint)
    expect(a1.jobs[0].jobId).not.toBe(b.jobs[0].jobId)
    expect(a1.jobs[0].jobId).toBe(jobIdFor('tenant-a', a1.jobs[0].fingerprint))
  })
  it('planHash changes with anything that would be sent or who it is for', () => {
    expect(plan('tenant-a').planHash).toBe(plan('tenant-a').planHash)
    expect(plan('tenant-a').planHash).not.toBe(plan('tenant-a', 'different').planHash)
    expect(plan('tenant-a').planHash).not.toBe(plan('tenant-b').planHash)
    expect(planGeneration({ tenantId: 'tenant-a', mode: 'hybrid', rowKeys: ['r1'], shared: t2i }).planHash).not.toBe(plan('tenant-a').planHash)
  })
  it('refuses unsafe tenant ids', () => {
    expect(() => planGeneration({ tenantId: '../etc', mode: 'free', rowKeys: [] })).toThrow(/tenantId/)
    expect(() => planGeneration({ tenantId: '', mode: 'free', rowKeys: [] })).toThrow(/tenantId/)
  })
})
