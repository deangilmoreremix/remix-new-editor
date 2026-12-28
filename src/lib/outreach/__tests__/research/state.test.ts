import { describe, it, expect } from 'vitest'
import { STATUSES, TERMINAL, BATCH_TARGETS, begin, applyUpdate, cancel, markResumable, retryTargets, approve, setOverride, rejectAsset, selectBackground, planBatch, statusCounts } from '../../research/state.js'
import { NOW } from './fixtures'

const c = (id: string, over: Record<string, string> = {}) => ({ id, firstName: 'A', lastName: id, email: `${id}@x.example`, company: 'Acme', website: `https://site${id}.example/`, address: '', ...over })
const start = (research: object, contact: ReturnType<typeof c>, jobId = 'j1', depth = 'quick') => begin(research, contact, { jobId, depth, now: 't0' })

describe('starting research', () => {
  it('queues an eligible prospect and refuses an ineligible one with the reason', () => {
    const r = start({}, c('1'))
    expect(r).toMatchObject({ started: true, jobId: 'j1' })
    expect(r.research['1']).toMatchObject({ status: 'queued', identity: 'site1.example', depth: 'quick', attempts: 1 })
    expect(start({}, c('2', { website: '' }))).toMatchObject({ started: false, reason: 'no website' })
  })
  it('is idempotent: starting again while running reuses the job, and a deeper request is a new job', () => {
    const a = start({}, c('1')).research
    expect(start(a, c('1'), 'j2')).toMatchObject({ started: false, reason: 'already running', jobId: 'j1' })
    expect(start(a, c('1'), 'j2', 'deep')).toMatchObject({ started: true, jobId: 'j2' })
  })
  it('never touches generated / sent / watched (research is its own state)', () => {
    const contact = { ...c('1'), generated: true, sent: true, watched: true }
    const r = start({}, contact as never)
    expect(Object.keys(r.research['1'])).not.toEqual(expect.arrayContaining(['generated', 'sent', 'watched']))
    expect(contact).toMatchObject({ generated: true, sent: true, watched: true })
  })
  it('knows its status vocabulary and the batch sizes the product targets', () => {
    expect(STATUSES).toEqual(['idle', 'queued', 'running', 'partial', 'complete', 'blocked', 'failed', 'cancelled', 'resumable'])
    expect(TERMINAL.has('complete') && TERMINAL.has('failed') && !TERMINAL.has('partial')).toBe(true)
    expect(BATCH_TARGETS).toEqual([30, 100, 250, 500])
  })
})

describe('late and stale answers', () => {
  const base = () => start({}, c('1')).research
  const upd = (r: object, over: object = {}) => applyUpdate(r, { contactId: '1', jobId: 'j1', currentWebsite: 'https://site1.example', status: 'running', ...over }, { now: 't1' })
  it('applies a matching update with progress and a partial snapshot', () => {
    const r = upd(base(), { progress: { pagesDiscovered: 9, pagesCompleted: 3 }, snapshot: { pages: 3 } })
    expect(r.applied).toBe(true)
    expect(r.research['1']).toMatchObject({ status: 'running', progress: { pagesDiscovered: 9, pagesCompleted: 3 }, snapshot: { pages: 3 } })
  })
  it('drops an answer from a replaced job, for a changed website, or for no record', () => {
    expect(upd(base(), { jobId: 'OLD' })).toMatchObject({ applied: false, reason: 'a newer job replaced this one' })
    expect(upd(base(), { currentWebsite: 'https://other.example' })).toMatchObject({ applied: false, reason: 'the prospect’s website changed' })
    expect(upd(base(), { contactId: '9' })).toMatchObject({ applied: false, reason: 'no such research' })
  })
  it('never overwrites a finished record, and never goes backwards or to a made-up status', () => {
    const done = upd(base(), { status: 'complete' }).research
    expect(upd(done, { status: 'running' })).toMatchObject({ applied: false, reason: 'already finished' })
    const running = upd(base(), {}).research
    expect(upd(running, { status: 'queued' })).toMatchObject({ applied: false, reason: 'cannot go back to queued' })
    expect(upd(base(), { status: 'bogus' }).applied).toBe(false)
    expect(upd(base(), { status: 'idle' }).applied).toBe(false)
  })
  it('keeps a long error short', () => {
    expect(upd(base(), { status: 'failed', error: 'x'.repeat(900) }).research['1'].error).toHaveLength(300)
  })
})

describe('cancel, resume and retry', () => {
  it('cancel stops pending work, keeps what was found, and leaves finished work alone', () => {
    let r = start({}, c('1')).research
    r = start(r, c('2')).research
    r = applyUpdate(r, { contactId: '2', jobId: 'j1', currentWebsite: 'https://site2.example', status: 'complete' }).research
    r = applyUpdate(r, { contactId: '1', jobId: 'j1', currentWebsite: 'https://site1.example', status: 'running', snapshot: { pages: 2 } }).research
    const out = cancel(r, ['1', '2', '3'], { now: 't2' })
    expect(out.stopped).toEqual(['1'])
    expect(out.research['1']).toMatchObject({ status: 'cancelled', snapshot: { pages: 2 } })
    expect(out.research['2'].status).toBe('complete')
  })
  it('marks work resumable after a reload, keeping its job and snapshot', () => {
    let r = start({}, c('1')).research
    r = applyUpdate(r, { contactId: '1', jobId: 'j1', currentWebsite: 'https://site1.example', status: 'running', snapshot: { pages: 2 } }).research
    r = { ...r, '2': { ...start({}, c('2')).research['2'], status: 'complete' } }
    const out = markResumable(r, { now: 't3' })
    expect(out['1']).toMatchObject({ status: 'resumable', jobId: 'j1', snapshot: { pages: 2 } })
    expect(out['2'].status).toBe('complete')
    expect(markResumable(undefined as never)).toEqual({})
  })
  it('retries failed prospects only, optionally within a selection', () => {
    const mk = (id: string, status: string) => ({ ...start({}, c(id)).research[id], status })
    const r = { '1': mk('1', 'failed'), '2': mk('2', 'complete'), '3': mk('3', 'failed'), '4': mk('4', 'cancelled') }
    expect(retryTargets(r)).toEqual(['1', '3'])
    expect(retryTargets(r, ['3', '2'])).toEqual(['3'])
  })
})

describe('what the user decided survives', () => {
  const decided = () => {
    let r = start({}, c('1')).research
    r = approve(r, '1', { phone: '+1 555' }, { now: 't5' })
    r = setOverride(r, '1', 'businessName', 'Acme & Sons')
    r = rejectAsset(r, '1', 'https://site1.example/ugly.jpg')
    r = rejectAsset(r, '1', 'https://site1.example/ugly.jpg')
    r = selectBackground(r, '1', { assetId: 'disc_2' })
    return r
  }
  it('records approvals, overrides (and clearing them), one rejection per asset, and the chosen background', () => {
    const r = decided()
    expect(r['1']).toMatchObject({ approved: { phone: '+1 555', approvedAt: 't5' }, overrides: { businessName: 'Acme & Sons' }, rejectedAssets: ['https://site1.example/ugly.jpg'], selectedBackground: { assetId: 'disc_2' } })
    expect(setOverride(r, '1', 'businessName', '')['1'].overrides).toEqual({})
    expect(approve(r, '9', { a: 1 })).toBe(r)
  })
  it('are kept across a refresh of the same site and across late results', () => {
    const r = decided()
    const finished = applyUpdate(r, { contactId: '1', jobId: 'j1', currentWebsite: 'https://site1.example', status: 'complete', snapshot: { s: 1 } }).research
    expect(finished['1']).toMatchObject({ overrides: { businessName: 'Acme & Sons' }, selectedBackground: { assetId: 'disc_2' } })
    const again = start(finished, c('1'), 'j2', 'deep').research['1']
    expect(again).toMatchObject({ jobId: 'j2', attempts: 2, rejectedAssets: ['https://site1.example/ugly.jpg'], overrides: { businessName: 'Acme & Sons' }, snapshot: { s: 1 } })
  })
  it('do NOT carry onto a different business when the website was changed', () => {
    const finished = applyUpdate(decided(), { contactId: '1', jobId: 'j1', currentWebsite: 'https://site1.example', status: 'complete', snapshot: { s: 1 } }).research
    const moved = start(finished, c('1', { website: 'https://brand-new.example' }), 'j3').research['1']
    expect(moved).toMatchObject({ identity: 'brand-new.example', snapshot: null, overrides: {}, rejectedAssets: [], selectedBackground: null, approved: {} })
  })
})

describe('planning a bulk run before it starts', () => {
  const contacts = [c('1', { website: 'https://shared.example' }), c('2', { website: 'https://shared.example' }), c('3'), c('4', { website: '' }), c('5', { website: 'https://facebook.com/x' })]
  it('considers ONLY the selected contacts', () => {
    const p = planBatch({ contacts, selectedIds: ['3', '4'] })
    expect(p.counts).toMatchObject({ considered: 2, eligible: 1, skipped: 1, sites: 1 })
    expect(p.skipped).toEqual([{ contactId: '4', reason: 'no website' }])
  })
  it('without a selection it plans everyone, shares one crawl per business, and reports the rest as skipped with reasons', () => {
    const p = planBatch({ contacts })
    expect(p.counts).toMatchObject({ considered: 5, eligible: 3, skipped: 2, sites: 2, newCrawls: 2, cached: 0 })
    expect(p.groups.find((g: { identity: string }) => g.identity === 'shared.example').contactIds).toEqual(['1', '2'])
    expect(p.sharedWith).toEqual([{ identity: 'shared.example', contactIds: ['1', '2'], branches: 1 }])
    expect(p.estimate).toBeNull() // no cost or time figure until one is measured
  })
  it('uses a valid stored result instead of crawling again, but not a shallow one for a deep request', () => {
    const entry = { website: 'https://shared.example', depth: 'deep', categories: [] as string[], fetchedAt: new Date(NOW - 3600e3).toISOString() }
    const cache = (id: string) => (id === 'shared.example' ? entry : null)
    expect(planBatch({ contacts, depth: 'deep', cache, now: NOW }).counts).toMatchObject({ cached: 1, newCrawls: 1 })
    expect(planBatch({ contacts, depth: 'complete_profile', cache, now: NOW }).counts).toMatchObject({ cached: 0, newCrawls: 2 })
  })
  it('skips work already running, flags a batch over the limit', () => {
    const running = start({}, c('3')).research
    expect(planBatch({ contacts, research: running }).skipped).toEqual(expect.arrayContaining([{ contactId: '3', reason: 'already being researched' }]))
    expect(planBatch({ contacts, maxBatch: 1 }).overLimit).toBe(true)
    expect(planBatch({ contacts, maxBatch: 5 }).overLimit).toBe(false)
  })
  it('counts statuses from the real records', () => {
    const r = { ...start({}, c('1')).research, '2': { ...start({}, c('2')).research['2'], status: 'failed' } }
    expect(statusCounts(r, ['1', '2', '3'])).toMatchObject({ queued: 1, failed: 1, idle: 1, complete: 0 })
    expect(statusCounts(r)).toMatchObject({ queued: 1, failed: 1 })
  })
})

describe('a finished prospect is left alone by a second run (campaign review)', () => {
  it('planBatch skips a complete prospect whose stored result is still valid, and does not skip it on refresh or when the result is gone', async () => {
    const { planBatch, begin, applyUpdate } = await import('../../research/state.js')
    const { siteIdentity } = await import('../../research/identity.js')
    const c = { id: 'a', firstName: 'A', website: 'https://one.example' }
    let research: any = begin({}, c, { jobId: 'j1', depth: 'quick' }).research
    research = applyUpdate(research, { contactId: 'a', jobId: 'j1', currentWebsite: c.website, status: 'complete' }).research
    const entry = { website: c.website, depth: 'quick', fetchedAt: new Date().toISOString(), profile: {} }
    const cache = (id: string) => (id === siteIdentity(c.website) ? entry : null)
    const again = planBatch({ contacts: [c], research, depth: 'quick', cache })
    expect(again.skipped).toEqual([{ contactId: 'a', reason: 'already researched' }]); expect(again.groups).toEqual([])
    expect(planBatch({ contacts: [c], research, depth: 'quick', cache, refresh: true }).groups).toHaveLength(1)
    expect(planBatch({ contacts: [c], research, depth: 'quick', cache: () => null }).groups).toHaveLength(1)
    expect(planBatch({ contacts: [c], research, depth: 'deep', cache }).groups).toHaveLength(1) // a deeper read is a new job
  })
})
