/**
 * Where the person approves AI generation for Bulk Create Hybrid / Full AI, in SmartVideo (never in the Postmill dialog):
 * the model, the prompt, the field the result fills, the price of one asset and the limits for one batch. It validates the draft
 * against the model catalog and shows the estimate for each mode before it will approve anything. Nothing is generated or sent
 * from here; approving only stores the request in memory (bulkGenerationApproval.ts) and lets the token endpoint be asked for a
 * spend authorization when Bulk Create opens. Identical in remix-new-editor and OpenHiggsBolt.
 */
import { useMemo, useState, useSyncExternalStore } from 'react'
import { GENERATION_TARGETS, type ApprovedGeneration, type GenerationKind, type ModelCatalogLike } from './bulkGeneration'
import { bulkGenerationApprovals, checkApprovalDraft, type ApprovalStore, type ApprovedBulkGeneration } from './bulkGenerationApproval'
import type { FieldTarget } from './bulkVideoFactory'
import { spendRefusedMessage } from '../../../../../services/postmill/bridge/src/videoOptions'

export interface BulkGenerationApprovalPanelProps {
  catalog: ModelCatalogLike
  /** Model ids offered as suggestions (the catalog's own ids). */
  modelIds?: Record<GenerationKind, string[]>
  store?: ApprovalStore
}

const usd = (n: number | null) => (n === null ? 'unknown' : `$${n.toFixed(2)}`)
const box = { display: 'grid', gap: 6, marginTop: 8, padding: 10, border: '1px solid #3f3f46', borderRadius: 8, fontSize: 12.5 } as const

/**
 * The limits for the batch. What counts is what the SERVER approved (the token's spend claim): it lowers a request that is above its
 * ceilings, or refuses it when a spend cap is reached. Until Bulk Create has asked for a token only the request is known, and it says so.
 */
function ApprovedLimits({ approved }: { approved: ApprovedBulkGeneration }) {
  const { spend: asked, granted, refused } = approved
  const askedText = `${asked.maxJobs} jobs and ${usd(asked.maxSpendUsd)}`
  if (granted) {
    const lowered = granted.maxJobs !== asked.maxJobs || granted.maxSpendUsd !== asked.maxSpendUsd
    return (
      <>
        <span data-testid="bulk-generation-granted">Approved by SmartVideo: up to {granted.maxJobs} jobs and {usd(granted.maxSpendUsd)}.</span>
        {lowered && <span data-testid="bulk-generation-lowered">You asked for up to {askedText}; SmartVideo's own limits for one batch applied instead.</span>}
      </>
    )
  }
  if (refused) {
    return (
      <>
        <span data-testid="bulk-generation-refused" role="alert" style={{ color: '#fbbf24' }}>{spendRefusedMessage(refused)} Nothing was approved for this batch, so Hybrid and Full stay off.</span>
        <span>You asked for up to {askedText}.</span>
      </>
    )
  }
  return <span data-testid="bulk-generation-requested">You asked for up to {askedText}. SmartVideo shows the amounts it actually approves once Bulk Create opens, and they can be lower.</span>
}

export function BulkGenerationApprovalPanel({ catalog, modelIds, store = bulkGenerationApprovals }: BulkGenerationApprovalPanelProps) {
  const approved = useSyncExternalStore(store.subscribe, store.get, store.get)
  const [kind, setKind] = useState<GenerationKind>('image')
  const [model, setModel] = useState('')
  const [prompt, setPrompt] = useState('')
  const [target, setTarget] = useState<FieldTarget>('productUrl')
  const [unit, setUnit] = useState('')
  const [maxJobs, setMaxJobs] = useState('10')
  const [maxSpend, setMaxSpend] = useState('5')
  const request: ApprovedGeneration = useMemo(() => ({ kind, model: model.trim(), prompt, target, unitCostUsd: unit.trim() === '' ? null : Number(unit) }), [kind, model, prompt, target, unit])
  const check = useMemo(() => checkApprovalDraft({ request, maxJobs: Number(maxJobs), maxSpendUsd: Number(maxSpend) }, catalog), [request, maxJobs, maxSpend, catalog])
  const targets = GENERATION_TARGETS[kind]

  if (approved) {
    return (
      <div data-testid="bulk-generation-approved" style={box}>
        <strong>AI generation approved for one Bulk Create batch</strong>
        <span>{approved.request.kind} · {approved.request.model} · fills {approved.request.target} · {usd(approved.request.unitCostUsd)} per asset</span>
        <ApprovedLimits approved={approved} />
        <span>Reopen Bulk Create in SmartSocial so it picks this up. Reloading this page clears it.</span>
        <button type="button" onClick={() => store.set(null)}>Withdraw approval</button>
      </div>
    )
  }
  return (
    <form
      data-testid="bulk-generation-form"
      style={box}
      onSubmit={(e) => { e.preventDefault(); if (check.errors.length === 0) store.set({ request, spend: { maxJobs: Number(maxJobs), maxSpendUsd: Number(maxSpend) }, approvedAt: Date.now() }) }}
    >
      <strong>Approve AI generation for Hybrid and Full AI (optional)</strong>
      <span>Free mode never uses this. Nothing is generated until you start a batch in Bulk Create, and it stops at the limits below.</span>
      <label>Asset type
        <select value={kind} onChange={(e) => { const k = e.target.value as GenerationKind; setKind(k); setTarget(GENERATION_TARGETS[k][0]) }}>
          <option value="image">Image</option><option value="video">Video</option>
        </select>
      </label>
      <label>Model
        <input list="bulk-gen-models" value={model} onChange={(e) => setModel(e.target.value)} placeholder="Model id from the catalog" />
        <datalist id="bulk-gen-models">{(modelIds?.[kind] ?? []).map((id) => <option key={id} value={id} />)}</datalist>
      </label>
      <label>Fills this field for rows that have none
        <select value={target} onChange={(e) => setTarget(e.target.value as FieldTarget)}>{targets.map((t) => <option key={t} value={t}>{t}</option>)}</select>
      </label>
      <label>Prompt (Hybrid: used as written. Full AI: use {'{businessName}'}, {'{headline}'}, {'{offer}'}, {'{cta}'} for each row)
        <textarea rows={3} value={prompt} onChange={(e) => setPrompt(e.target.value)} />
      </label>
      <label>Price of one generated asset, USD (from your provider)
        <input inputMode="decimal" value={unit} onChange={(e) => setUnit(e.target.value)} />
      </label>
      <label>Max jobs for one batch <input inputMode="numeric" value={maxJobs} onChange={(e) => setMaxJobs(e.target.value)} /></label>
      <label>Max spend for one batch, USD <input inputMode="decimal" value={maxSpend} onChange={(e) => setMaxSpend(e.target.value)} /></label>
      <span data-testid="bulk-generation-estimate">
        For 10 rows: Hybrid {check.hybrid.jobs} job · about {usd(check.hybrid.estimatedCostUsd)}; Full AI {check.full.jobs} jobs · about {usd(check.full.estimatedCostUsd)}.
      </span>
      {check.errors.map((m) => <span key={m} role="alert" style={{ color: '#f87171' }}>{m}</span>)}
      <button type="submit" disabled={check.errors.length > 0}>Approve for the next batch</button>
    </form>
  )
}

export default BulkGenerationApprovalPanel
