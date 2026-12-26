/**
 * What the person approved in SmartVideo for Hybrid / Full AI generation in Bulk Create: the request (model, prompt, target field,
 * unit price) and the limits for ONE batch (max jobs, max spend). Kept in memory only: a reload asks again, and nothing here is
 * ever sent to Postmill. The limits go to this app's own token endpoint, which signs the spend authorization (or refuses);
 * the request is read by `createBulkGenerate` when a batch starts.
 * Identical in remix-new-editor and OpenHiggsBolt.
 */
import { MAX_PROMPT_CHARS, estimateBulkGeneration, validateApproved, type ApprovedGeneration, type GenerationEstimate, type ModelCatalogLike } from './bulkGeneration'

export interface BatchSpendRequest { maxJobs: number; maxSpendUsd: number }
export interface ApprovedBulkGeneration { request: ApprovedGeneration; spend: BatchSpendRequest; approvedAt: number }

/** Hard ceiling in the UI. The server clamps (and may refuse) independently. */
export const MAX_APPROVABLE_JOBS = 500

export interface ApprovalStore {
  get(): ApprovedBulkGeneration | null
  set(value: ApprovedBulkGeneration | null): void
  subscribe(fn: () => void): () => void
}

export function createApprovalStore(): ApprovalStore {
  let current: ApprovedBulkGeneration | null = null
  const subs = new Set<() => void>()
  return {
    get: () => current,
    set(value) { current = value; for (const fn of [...subs]) fn() },
    subscribe(fn) { subs.add(fn); return () => { subs.delete(fn) } },
  }
}

/** The store the Bulk Create host and its approval panel share. */
export const bulkGenerationApprovals: ApprovalStore = createApprovalStore()

export interface ApprovalDraft {
  request: ApprovedGeneration
  maxJobs: number
  maxSpendUsd: number
}

export interface ApprovalCheck {
  /** Empty = it can be approved. */
  errors: string[]
  /** What each mode would cost for `sampleRows` rows with the drafted request (a preview; the real numbers use the real rows at start). */
  hybrid: GenerationEstimate
  full: GenerationEstimate
}

/** Validate a draft and show the estimate for a sample row count. Pure. */
export function checkApprovalDraft(draft: ApprovalDraft, catalog: ModelCatalogLike, sampleRows = 10): ApprovalCheck {
  const errors: string[] = []
  if (!Number.isInteger(draft.maxJobs) || draft.maxJobs < 1 || draft.maxJobs > MAX_APPROVABLE_JOBS) errors.push(`Max jobs must be a whole number from 1 to ${MAX_APPROVABLE_JOBS}.`)
  if (!Number.isFinite(draft.maxSpendUsd) || draft.maxSpendUsd <= 0) errors.push('Max spend must be more than $0.')
  if (draft.request.unitCostUsd === null || !Number.isFinite(draft.request.unitCostUsd) || draft.request.unitCostUsd < 0) errors.push('Enter the price of one generated asset from your provider; it is never guessed.')
  if (draft.request.prompt.length > MAX_PROMPT_CHARS) errors.push(`The prompt is longer than ${MAX_PROMPT_CHARS} characters.`)
  const spend = { maxJobs: draft.maxJobs, maxSpendUsd: draft.maxSpendUsd }
  const rows = Array.from({ length: sampleRows }, (_, i) => ({ businessName: `Business ${i + 1}`, headline: `Headline ${i + 1}`, offer: `Offer ${i + 1}`, cta: `Call ${i + 1}` }))
  const fieldMap = { businessName: 'businessName', headline: 'headline', offer: 'offer', cta: 'cta' } as const
  const hybrid = estimateBulkGeneration({ mode: 'hybrid', rows, fieldMap, approved: draft.request, spend, catalog })
  const full = estimateBulkGeneration({ mode: 'full', rows, fieldMap, approved: draft.request, spend, catalog })
  // A draft is approvable when the request is valid for at least one mode (a prompt with {businessName} is Full only, one without is Hybrid only).
  const [forHybrid, forFull] = [validateApproved(draft.request, 'hybrid', catalog), validateApproved(draft.request, 'full', catalog)]
  if (forHybrid.length > 0 && forFull.length > 0) {
    const shared = forHybrid.filter((m) => forFull.includes(m))
    // Problems both modes share (unknown model, empty prompt...) are the real ones; otherwise the two modes disagree only about {fields}.
    errors.push(...(shared.length > 0 ? shared : [forHybrid[0], forFull[0]]))
  }
  return { errors: [...new Set(errors)], hybrid, full }
}
