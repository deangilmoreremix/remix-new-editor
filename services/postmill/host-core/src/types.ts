/**
 * Shared types of the host approval layer (services/postmill/host-core). This folder is IDENTICAL in remix-new-editor and
 * OpenHiggsBolt: nothing here imports from either host app. Everything host specific (Clerk, Supabase credentials, the real
 * publish orchestrator) is passed in by the host's own files.
 */
import type { PublishApproval } from '../../muapi/src/publish/types'
import type { SpendAuthorization } from '../../muapi/src/spend'

export type ApprovalKind = 'publish' | 'spend'
/**
 * The signing domain of a document. `publish` and `spend` are the original two. PORT-FIX-02: each native action approval (reply, like, delete,
 * thread) has its OWN domain, so a signature made for one can never verify for another. Rows are still stored with kind `publish` (the
 * database check allows only `publish` and `spend`; the document's `action` keeps the rows apart).
 */
export type SigningKind = ApprovalKind | 'native-action:reply' | 'native-action:like' | 'native-action:delete' | 'native-action:thread'
export type ApprovalDoc = PublishApproval | SpendAuthorization

/** One issued approval. The row exists ONLY because a host endpoint signed and stored it; a forged document has no row. */
export interface ApprovalRow {
  kind: ApprovalKind
  /** `docHashOf(kind, doc)`: the identity of the exact document (signature excluded). */
  docHash: string
  /** The authenticated user it was issued to (equals `doc.approvedBy`). */
  userId: string
  /** postId (publish) or planHash (spend), for audit queries. */
  subject: string
  doc: Record<string, unknown>
  signature: string
  issuedAt: string
  expiresAt: string
  usedAt: string | null
  usedBy: string | null
}

/** Durable row port. `markUsed` MUST be atomic (one winner among concurrent callers) and only succeed while unused and unexpired. */
export interface ApprovalRowStore {
  /** Resolves false when a row with the same (kind, docHash) already exists. */
  insert(row: ApprovalRow): Promise<boolean>
  get(kind: ApprovalKind, docHash: string): Promise<ApprovalRow | null>
  markUsed(kind: ApprovalKind, docHash: string, userId: string, nowIso: string, usedBy: string): Promise<boolean>
  /**
   * The newest UNUSED, UNEXPIRED row of this kind issued to this user for this subject (planHash for spend), or null. Read only.
   * Used by the agent tools to find the approval the person already gave for exactly one plan; the row is still consumed through
   * `markUsed` (atomic), so finding it grants nothing by itself.
   */
  findUnused(kind: ApprovalKind, userId: string, subject: string, nowIso: string): Promise<ApprovalRow | null>
}

export interface HttpResult {
  status: number
  body: Record<string, unknown>
}

export class ApprovalConfigError extends Error {
  readonly code = 'not_configured'
}
