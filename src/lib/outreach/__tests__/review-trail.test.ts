import { describe, expect, it } from 'vitest'
import { approvalTrail, describeEntry, revisionDay } from '../review/trail.js'
import { approveVar, rejectVar, revokeVar, VAR_TRAIL_MAX } from '../research/approvedVars.js'

const at = (i: number) => `2026-12-01T10:${String(i).padStart(2, '0')}:00.000Z`
const rec0 = (): Record<string, any> => ({ 7: { contactId: '7', status: 'complete', approved: {}, overrides: {}, snapshot: { ref: 'acme.example', at: '2026-12-01T10:00:00Z' } } })

describe('approvalTrail: approved business variables, compact', () => {
  it('lists only what has a trail, with date, research day, note and source', () => {
    let research: any = rec0()
    research = approveVar(research, '7', 'price', { value: '$1,200.00', sourceUrl: 'https://acme.example/p', readAt: '2026-12-01T09:00:00Z' }, { now: at(2), note: 'matches the page' }).research
    research = rejectVar(research, '7', 'price', { value: '$1,300.00', sourceUrl: 'https://acme.example/p2', readAt: '2026-12-01T09:30:00Z' }, { now: at(3) }).research
    const g = approvalTrail({ rec: research['7'] })
    expect(g.map((x: any) => x.key)).toEqual(['var:price'])
    expect(g[0].entries).toHaveLength(2)
    expect(g[0].lines[0]).toMatch(/^Rejected 2026-12-01 · research of 2026-12-01 · “\$1,300\.00” · from https:\/\/acme\.example\/p2 \(read 2026-12-01\)/)
    expect(g[0].lines[1]).toMatch(/note: matches the page/)
    expect(approvalTrail({})).toEqual([]); expect(revisionDay('a@2026-12-05T00:00:00Z')).toBe('2026-12-05'); expect(describeEntry({ decision: 'approved', method: 'typed', value: 'x' })).toMatch(/typed by you/)
  })
  it('a take-back shows as Taken back, newest first, and the trail is capped', () => {
    let r: any = rec0()
    r = approveVar(r, '7', 'email', { value: 'a@acme.example', typed: true }, { now: at(1) }).research
    r = revokeVar(r, '7', 'email', { now: at(2) }).research
    expect(approvalTrail({ rec: r['7'] })[0].lines[0]).toMatch(/^Taken back 2026-12-01/)
    for (let i = 0; i < 20; i++) r = (i % 2 ? rejectVar : approveVar)(r, '7', 'headline', { value: 'Plumbing done right', typed: true }, { now: at(i) }).research
    expect(approvalTrail({ rec: r['7'] }).find((g: any) => g.key === 'var:headline')!.entries).toHaveLength(VAR_TRAIL_MAX)
  })
})
