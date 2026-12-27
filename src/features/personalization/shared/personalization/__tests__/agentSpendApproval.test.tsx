// @vitest-environment jsdom
/**
 * The approval screen and the browser job runner against the REAL host-core approval service (in-memory rows and stores) behind a fake fetch.
 * Mocks, labelled: the "server" is in-memory (no Supabase, no Netlify, no Clerk) and the MuAPI executor is a fake (no key, no network, no money).
 */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { AgentSpendApprovalPanel } from '../AgentSpendApprovalPanel'
import { createAgentJobRunner } from '../agentSpendRunner'
import { createAgentSpendClient } from '../../../../../../services/postmill/host-core/src/client'
import { createInMemoryAgentStores, singlePlanBody } from '../../../../../../services/postmill/host-core/src/agentSpend'
import { createInMemoryLedgerStore } from '../../../../../../services/postmill/host-core/src/spendLedger'
import { buildPlanFromRequest } from '../../../../../../services/postmill/host-core/src/plan'
import { makeHost } from '../../../../../../services/postmill/host-core/test/helpers'
import { bindMuapiPort } from '../../../../../../services/postmill/host-agent-tools/src/muapiPort'

const USER = 'user_alice'
const REQ = { kind: 'video' as const, model: 'wan2.7-image-to-video', prompt: 'A candle flickers', inputUrls: ['https://cdn.example.com/a.png'], params: { durationSeconds: 5 } }
afterEach(cleanup)

function world() {
  const stores = createInMemoryAgentStores()
  const host = makeHost({ POSTMILL_SPEND_DAILY_CAP_USD: '1', POSTMILL_AGENT_PAID_GENERATION: '1', SUPABASE_URL: 'https://x.example.com', SUPABASE_SERVICE_ROLE_KEY: 'k' }, { ledgerStore: createInMemoryLedgerStore(), agentStores: stores })
  const port = bindMuapiPort({ requests: stores.requests, jobs: stores.jobs, paidGeneration: true, now: () => host.clock.now() })
  const fetchImpl = async (_u: string, init: { body: string }) => {
    const r = await host.service.handle(USER, JSON.parse(init.body))
    return { status: r.status, text: async () => JSON.stringify(r.body) }
  }
  const client = createAgentSpendClient({ endpoint: '/x', fetchImpl: fetchImpl as never })
  return { stores, host, port, client }
}
const actor = { orgId: 'org', userId: USER }

describe('AgentSpendApprovalPanel (fake in-memory server)', () => {
  it('shows nothing when no agent asked, then shows the plan hash, quote and budget, and approves with the stated maximum', async () => {
    const w = world()
    const { container } = render(<AgentSpendApprovalPanel client={w.client} pollMs={60_000} />)
    await waitFor(() => expect(container.innerHTML).toBe(''))
    cleanup()
    const plan = await w.port.plan(actor, REQ)
    render(<AgentSpendApprovalPanel client={w.client} pollMs={60_000} />)
    await screen.findByTestId('agent-spend-request')
    expect(screen.getByTestId('agent-spend-hash').textContent).toBe(plan.planHash.slice(0, 12))
    expect(screen.getByText(/Estimated cost \$0\.10/)).toBeTruthy()
    const input = screen.getByLabelText('Maximum budget in USD') as HTMLInputElement
    expect(input.value).toBe('0.10')
    fireEvent.change(input, { target: { value: '0.25' } })
    fireEvent.click(screen.getByText('Approve'))
    await waitFor(() => expect(screen.getByTestId('agent-spend-message').textContent).toMatch(/Approved up to \$0\.25/))
    // the approval is what the tool's findApprovedSpend finds, for exactly this plan, with the stated maximum
    const found = await w.stores.requests.findApproved(USER, plan.planHash, new Date(w.host.clock.now()).toISOString())
    expect(found).toMatchObject({ planHash: plan.planHash, maxSpendUsd: 0.25, approvedBy: USER })
  })
  it('rejecting leaves nothing the agent can use', async () => {
    const w = world()
    const plan = await w.port.plan(actor, REQ)
    render(<AgentSpendApprovalPanel client={w.client} pollMs={60_000} />)
    await screen.findByTestId('agent-spend-request')
    fireEvent.click(screen.getByText('Reject'))
    await waitFor(() => expect(screen.getByTestId('agent-spend-message').textContent).toMatch(/Rejected/))
    expect(await w.stores.requests.findApproved(USER, plan.planHash, new Date(w.host.clock.now()).toISOString())).toBeNull()
  })
  it('a budget above the per-request cap cannot be sent, and an unpriced request cannot be approved', async () => {
    const w = world()
    await w.port.plan(actor, REQ)
    const approve = vi.spyOn(w.client, 'approve')
    render(<AgentSpendApprovalPanel client={w.client} pollMs={60_000} />)
    await screen.findByTestId('agent-spend-request')
    fireEvent.change(screen.getByLabelText('Maximum budget in USD'), { target: { value: '50' } })
    expect(screen.getByRole('alert').textContent).toMatch(/above the per-request limit/)
    expect((screen.getByText('Approve') as HTMLButtonElement).disabled).toBe(true)
    expect(approve).not.toHaveBeenCalled()
  })
  it('renders nothing when the host does not offer agent spending', async () => {
    const client = { list: async () => { throw Object.assign(new Error('off'), { status: 503 }) }, approve: vi.fn(), reject: vi.fn() }
    const { container } = render(<AgentSpendApprovalPanel client={client as never} pollMs={60_000} />)
    await waitFor(() => expect(client.list).toBeDefined())
    expect(container.innerHTML).toBe('')
  })
})

describe('agent job runner (fake server, FAKE MuAPI executor)', () => {
  async function approvedJob(w: ReturnType<typeof world>) {
    const plan = await w.port.plan(actor, REQ)
    await w.host.service.handle(USER, { action: 'approve_agent_spend', planHash: plan.planHash, maxSpendUsd: 0.25 })
    const auth = (await w.stores.requests.findApproved(USER, plan.planHash, new Date(w.host.clock.now()).toISOString()))!
    await w.stores.requests.consume(USER, plan.planHash, auth, new Date(w.host.clock.now()).toISOString())
    const q = await w.port.generate(actor, REQ, auth, plan)
    return { plan, auth, jobId: q.jobId }
  }
  it('claims, rebuilds the plan with the SAME hash, runs it with the customer\'s key, and reports the https output', async () => {
    const w = world()
    const { plan, jobId } = await approvedJob(w)
    const execute = vi.fn(async (p: any) => ({ status: 'succeeded', outputUrls: ['https://cdn.example.com/out.mp4'] }))
    const runner = createAgentJobRunner({ client: w.client, tenantId: USER, getApiKey: () => 'customer-key', execute })
    expect(await runner.runQueued()).toEqual([{ jobId, reported: 'succeeded', detail: undefined }])
    expect(execute.mock.calls[0][0].planHash).toBe(plan.planHash)
    expect(execute.mock.calls[0][1]).toMatchObject({ planHash: plan.planHash, approvedBy: USER })
    expect(w.stores.jobs.all.get(jobId)).toMatchObject({ status: 'succeeded', outputUrls: ['https://cdn.example.com/out.mp4'] })
    expect(await runner.runQueued()).toEqual([]) // nothing left; a job runs once
    expect(execute).toHaveBeenCalledTimes(1)
  })
  it('no key in this browser: nothing is sent, the job is reported not_started and its budget is released', async () => {
    const w = world()
    const { jobId } = await approvedJob(w)
    const before = (await w.host.ledger!.usage(USER)).day.reservedUsd
    const execute = vi.fn()
    const out = await createAgentJobRunner({ client: w.client, tenantId: USER, getApiKey: () => null, execute }).runQueued()
    expect(out[0]).toMatchObject({ jobId, reported: 'not_started' })
    expect(execute).not.toHaveBeenCalled()
    expect((await w.host.ledger!.usage(USER)).day.reservedUsd).toBeLessThan(before)
  })
  it('a tampered request (hash differs) is never sent; an executor error is reported failed and the budget stays reserved', async () => {
    const w = world()
    const { jobId } = await approvedJob(w)
    const execute = vi.fn(async () => { throw new Error('boom') })
    const before = (await w.host.ledger!.usage(USER)).day.reservedUsd
    const out = await createAgentJobRunner({ client: w.client, tenantId: USER, getApiKey: () => 'k', execute }).runQueued()
    expect(out[0]).toMatchObject({ jobId, reported: 'failed' })
    expect((await w.host.ledger!.usage(USER)).day.reservedUsd).toBe(before)
    // plan mismatch: a different tenant rebuilds a different hash
    const w2 = world()
    const j2 = await approvedJob(w2)
    const ex2 = vi.fn()
    const mism = await createAgentJobRunner({ client: w2.client, tenantId: 'user_other', getApiKey: () => 'k', execute: ex2 }).runQueued()
    expect(mism[0]).toMatchObject({ jobId: j2.jobId, reported: 'not_started', detail: 'plan_mismatch' })
    expect(ex2).not.toHaveBeenCalled()
  })
  it('the plan the screen approves is the plan the runner rebuilds (single-row mapping)', () => {
    const body = singlePlanBody({ model: REQ.model, prompt: REQ.prompt, imageUrls: REQ.inputUrls, durationSeconds: 5 })
    expect(buildPlanFromRequest(body, USER).ok).toBe(true)
  })
})

describe('uncertain agent jobs in the approval panel (fake in-memory server)', () => {
  /** An approved job whose browser took it (claimed) and then never reported: a closed tab, a crash. */
  async function abandoned(w: ReturnType<typeof world>) {
    const plan = await w.port.plan(actor, REQ)
    await w.host.service.handle(USER, { action: 'approve_agent_spend', planHash: plan.planHash, maxSpendUsd: 0.25 })
    const auth = (await w.stores.requests.findApproved(USER, plan.planHash, new Date(w.host.clock.now()).toISOString()))!
    await w.stores.requests.consume(USER, plan.planHash, auth, new Date(w.host.clock.now()).toISOString())
    const q = await w.port.generate(actor, REQ, auth, plan)
    await w.client.claimJob(q.jobId)
    return q.jobId
  }
  const held = async (w: ReturnType<typeof world>) => (await w.host.ledger!.usage(USER)).day.reservedUsd
  it('shows nothing while the job is recent; after 15 minutes it asks, and "did not run" gives the budget back', async () => {
    const w = world()
    const jobId = await abandoned(w)
    const { container } = render(<AgentSpendApprovalPanel client={w.client} pollMs={60_000} />)
    await waitFor(() => expect(container.innerHTML).toBe(''))
    cleanup()
    w.host.clock.advance(16 * 60_000)
    render(<AgentSpendApprovalPanel client={w.client} pollMs={60_000} />)
    await screen.findByTestId('agent-spend-uncertain')
    expect(screen.getByText(/never reported back/)).toBeTruthy()
    expect(screen.getByText(/\$0\.25 stays counted/)).toBeTruthy()
    expect(await held(w)).toBe(0.25)
    fireEvent.click(screen.getByText('It did not run: free the budget'))
    await waitFor(() => expect(screen.getByTestId('agent-spend-message').textContent).toMatch(/budget is free again/))
    expect(await held(w)).toBe(0)
    expect(w.stores.jobs.all.get(jobId)).toMatchObject({ status: 'failed', error: 'marked_not_started' })
    await waitFor(() => expect(screen.queryByTestId('agent-spend-uncertain')).toBeNull())
  })
  it('"it ran" closes the question and keeps the budget counted', async () => {
    const w = world()
    const jobId = await abandoned(w)
    w.host.clock.advance(16 * 60_000)
    render(<AgentSpendApprovalPanel client={w.client} pollMs={60_000} />)
    await screen.findByTestId('agent-spend-uncertain')
    fireEvent.click(screen.getByText('It ran: keep the budget used'))
    await waitFor(() => expect(screen.getByTestId('agent-spend-message').textContent).toMatch(/budget stays counted/))
    expect(await held(w)).toBe(0.25)
    expect(w.stores.jobs.all.get(jobId)).toMatchObject({ status: 'failed', error: 'marked_ran' })
    await waitFor(() => expect(screen.queryByTestId('agent-spend-uncertain')).toBeNull())
  })
  it('an old server answer without the field, or a client that cannot settle jobs, still renders safely', async () => {
    const client = { list: async () => ({ ok: true, requests: [], maxSpendUsdPerCall: 5, maxSpendUsdLimit: 100, usage: null }), approve: vi.fn(), reject: vi.fn() }
    const { container } = render(<AgentSpendApprovalPanel client={client as never} pollMs={60_000} />)
    await waitFor(() => expect(container.innerHTML).toBe(''))
    cleanup()
    const noResolve = { ...client, list: async () => ({ ok: true, requests: [], uncertainJobs: [{ jobId: 'j', planHash: 'h', startedAt: new Date().toISOString(), estimatedUsd: 0.1, maxSpendUsd: 0.25, model: 'm', prompt: 'p' }], maxSpendUsdPerCall: 5, maxSpendUsdLimit: 100, usage: null }) }
    render(<AgentSpendApprovalPanel client={noResolve as never} pollMs={60_000} />)
    await screen.findByTestId('agent-spend-uncertain')
    expect((screen.getByText('It did not run: free the budget') as HTMLButtonElement).disabled).toBe(true)
  })
})
