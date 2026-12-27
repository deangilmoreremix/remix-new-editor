/**
 * Where the signed-in customer approves or rejects what an AI agent wants to spend, inside SmartVideo (never in the Postmill UI and never by
 * the agent). For each pending proposal it shows the plan hash, what will be generated, the QUOTED estimate (recomputed by the server from
 * the stored request, not taken from the agent) and the maximum budget the customer is willing to authorize (default: the estimate rounded up
 * to the cent, never above the per-request cap). Approving asks the host to sign a single-use, time-limited authorization; the signed document
 * stays on the server. Approved jobs are then run by this browser with the customer's own MuAPI key (agentSpendRunner.ts).
 * A job this browser took and never reported on (closed tab, crash) is listed here as UNCERTAIN after 15 minutes, with its budget still counted:
 * the customer says it ran (the budget stays used) or did not run (the budget is given back). Nothing releases it for them.
 * Renders nothing when there is nothing to decide, or when the host does not offer agent spending (503 not_configured).
 * Identical in remix-new-editor and OpenHiggsBolt.
 */
import { useCallback, useEffect, useRef, useState } from 'react'
import type { AgentSpendClient, AgentSpendView, AgentUncertainJob } from '../../../../../services/postmill/host-core/src/client'
import type { AgentJobRunner } from './agentSpendRunner'

export interface AgentSpendApprovalPanelProps {
  client: Pick<AgentSpendClient, 'list' | 'approve' | 'reject'> & Partial<Pick<AgentSpendClient, 'resolveJob'>>
  /** Runs queued jobs after an approval and on every refresh. Omit to only approve. */
  runner?: Pick<AgentJobRunner, 'runQueued'>
  pollMs?: number
}

type Usage = Awaited<ReturnType<AgentSpendClient['list']>>['usage']
const usd = (n: number | null | undefined) => (typeof n === 'number' ? `$${n.toFixed(2)}` : 'unknown')
const box = { display: 'grid', gap: 6, marginTop: 8, padding: 10, border: '1px solid #3f3f46', borderRadius: 8, fontSize: 12.5 } as const
const cents = (n: number) => Math.ceil(Math.round(n * 1e6) / 1e4) / 100

export function AgentSpendApprovalPanel({ client, runner, pollMs = 15_000 }: AgentSpendApprovalPanelProps) {
  const [requests, setRequests] = useState<AgentSpendView[]>([])
  const [uncertain, setUncertain] = useState<AgentUncertainJob[]>([])
  const [cap, setCap] = useState<{ perCall: number; usage: Usage } | null>(null)
  const [budget, setBudget] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState<string | null>(null)
  const [message, setMessage] = useState<string | null>(null)
  const [off, setOff] = useState(false)
  const alive = useRef(true)

  const refresh = useCallback(async () => {
    try {
      const r = await client.list()
      if (!alive.current) return
      setRequests(r.requests)
      setUncertain(Array.isArray(r.uncertainJobs) ? r.uncertainJobs : [])
      setCap({ perCall: r.maxSpendUsdPerCall, usage: r.usage })
      setOff(false)
    } catch (e) {
      const status = (e as { status?: number })?.status
      if (alive.current && (status === 503 || status === 401 || status === 403)) { setOff(true); setRequests([]); setUncertain([]) }
    }
    try { await runner?.runQueued() } catch { /* a runner problem never blocks the screen */ }
  }, [client, runner])

  useEffect(() => {
    alive.current = true
    void refresh()
    const t = setInterval(() => { void refresh() }, pollMs)
    return () => { alive.current = false; clearInterval(t) }
  }, [refresh, pollMs])

  if (off || (requests.length === 0 && uncertain.length === 0 && !message)) return null

  const quoted = (r: AgentSpendView) => (r.plan.cost.status === 'known' ? r.plan.cost.totalUsd : null)
  const limitFor = (r: AgentSpendView) => {
    const q = quoted(r)
    const raw = budget[r.planHash]
    const n = raw === undefined || raw === '' ? (q === null ? NaN : cents(q)) : Number(raw)
    return n
  }
  async function decide(r: AgentSpendView, approve: boolean) {
    setBusy(r.planHash); setMessage(null)
    try {
      if (approve) {
        const n = limitFor(r)
        if (!Number.isFinite(n) || n <= 0) { setMessage('Enter the most you are willing to spend on this request.'); return }
        await client.approve(r.planHash, n)
        setMessage(`Approved up to ${usd(n)}. It runs in this browser with your own MuAPI key; keep this tab open.`)
      } else {
        await client.reject(r.planHash)
        setMessage('Rejected. The agent cannot spend on that request.')
      }
      await refresh()
    } catch (e) {
      setMessage((e as Error)?.message || 'That could not be saved. Nothing was approved.')
    } finally { if (alive.current) setBusy(null) }
  }

  async function settle(j: AgentUncertainJob, outcome: 'not_started' | 'ran') {
    if (!client.resolveJob) return
    setBusy(j.jobId); setMessage(null)
    try {
      const r = await client.resolveJob(j.jobId, outcome)
      setMessage(r.budget === 'released' ? 'Marked as not run. That budget is free again.' : 'Marked as run. That budget stays counted.')
      await refresh()
    } catch (e) {
      setMessage((e as Error)?.message || 'That could not be saved. Nothing changed.')
    } finally { if (alive.current) setBusy(null) }
  }

  return (
    <section data-testid="agent-spend-panel" aria-label="AI agent spend approvals" style={{ display: 'grid', gap: 8 }}>
      {requests.map((r) => {
        const q = quoted(r)
        const n = limitFor(r)
        const over = cap && Number.isFinite(n) && n > cap.perCall
        return (
          <div key={r.planHash} data-testid="agent-spend-request" style={box}>
            <strong>An AI agent wants to spend on a generation</strong>
            <span>{r.summary}</span>
            <span>Model {r.request.model}{r.request.durationSeconds ? `, ${r.request.durationSeconds}s` : ''}. Prompt: {r.request.prompt}</span>
            <span>Estimated cost {usd(q)}{q === null ? ' (the model has no listed price: it cannot be approved)' : ''}. Plan <code data-testid="agent-spend-hash">{r.planHash.slice(0, 12)}</code></span>
            <label>Most you will allow (USD)
              <input
                inputMode="decimal" aria-label="Maximum budget in USD" disabled={q === null}
                value={budget[r.planHash] ?? (q === null ? '' : cents(q).toFixed(2))}
                onChange={(e) => setBudget((b) => ({ ...b, [r.planHash]: e.target.value }))}
              />
            </label>
            {over && <span role="alert">That is above the per-request limit of {usd(cap!.perCall)}.</span>}
            {cap?.usage && <span>Spent or reserved today {usd(cap.usage.day.reservedUsd)}{cap.usage.day.capUsd !== null ? ` of ${usd(cap.usage.day.capUsd)}` : ''}; this month {usd(cap.usage.month.reservedUsd)}{cap.usage.month.capUsd !== null ? ` of ${usd(cap.usage.month.capUsd)}` : ''}.</span>}
            <span>
              <button type="button" disabled={busy !== null || q === null || !!over} onClick={() => { void decide(r, true) }}>Approve</button>{' '}
              <button type="button" disabled={busy !== null} onClick={() => { void decide(r, false) }}>Reject</button>
            </span>
          </div>
        )
      })}
      {uncertain.map((j) => (
        <div key={j.jobId} data-testid="agent-spend-uncertain" style={box}>
          <strong>An approved generation never reported back</strong>
          <span>Model {j.model}. Prompt: {j.prompt}</span>
          <span>It started {new Date(j.startedAt).toLocaleString()} in a browser that did not finish. It may or may not have been billed, so {usd(j.maxSpendUsd)} stays counted against your limits until you say what happened.</span>
          <span>
            <button type="button" disabled={busy !== null || !client.resolveJob} onClick={() => { void settle(j, 'not_started') }}>It did not run: free the budget</button>{' '}
            <button type="button" disabled={busy !== null || !client.resolveJob} onClick={() => { void settle(j, 'ran') }}>It ran: keep the budget used</button>
          </span>
        </div>
      ))}
      {message && <span role="status" data-testid="agent-spend-message" style={{ fontSize: 12.5 }}>{message}</span>}
    </section>
  )
}
