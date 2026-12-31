/**
 * Durable, single-use approval store. Implements agent-tools' `ApprovalStore` (`consume`) on top of an `ApprovalRowStore`.
 * A document is redeemable only when the host issued exactly this document (its row exists and the signature matches), it is
 * unused, and it has not expired. Consumption is one atomic conditional update in the database.
 */
import { hashOf } from '../../muapi/src/hash'
import type { SpendAuthorization } from '../../muapi/src/spend'
import type { ApprovalDoc, ApprovalKind, ApprovalRow, ApprovalRowStore } from './types'

export function stripSignature(doc: unknown): Record<string, unknown> {
  const { signature: _s, ...rest } = (doc && typeof doc === 'object' ? doc : {}) as Record<string, unknown>
  return rest
}

export const docHashOf = (kind: ApprovalKind, doc: unknown): string => hashOf({ k: kind, d: stripSignature(doc) })

export interface ApprovalStoreOptions {
  now?: () => number
}

export function createApprovalStore(rows: ApprovalRowStore, opts: ApprovalStoreOptions = {}) {
  const now = opts.now ?? Date.now
  return {
    /** Record a freshly signed document. Throws when the identical document was already issued. */
    async issue(kind: ApprovalKind, doc: ApprovalDoc, signature: string): Promise<void> {
      const d = doc as unknown as Record<string, unknown>
      const row: ApprovalRow = {
        kind,
        docHash: docHashOf(kind, d),
        userId: String(d.approvedBy),
        subject: String(kind === 'publish' ? d.postId : d.planHash),
        doc: stripSignature(d),
        signature,
        issuedAt: String(d.approvedAt),
        expiresAt: String(d.expiresAt),
        usedAt: null,
        usedBy: null,
      }
      if (!(await rows.insert(row))) throw new Error('approval_already_issued')
    },

    /** The `ApprovalStore.consume` contract of agent-tools: true exactly once, only for a document this host issued. Never throws for "unknown" or "used". */
    async consume(kind: ApprovalKind, doc: ApprovalDoc, usedBy = 'redeem'): Promise<boolean> {
      const d = doc as unknown as Record<string, unknown>
      if (!d || typeof d.approvedBy !== 'string' || typeof d.expiresAt !== 'string') return false
      const t = now()
      if (!(Date.parse(d.expiresAt) > t)) return false
      const hash = docHashOf(kind, d)
      const row = await rows.get(kind, hash)
      if (!row || row.usedAt || row.userId !== d.approvedBy) return false
      if (kind === 'publish' && row.signature !== d.signature) return false
      if (!(Date.parse(row.expiresAt) > t)) return false
      return rows.markUsed(kind, hash, row.userId, new Date(t).toISOString(), usedBy)
    },

    /**
     * The spend authorization this user already approved in the host UI for exactly this plan hash: unused and unexpired, newest first.
     * Null when there is none. Read only: the caller still has to `consume` it. Matches agent-tools' `findApprovedSpend`.
     */
    async findApprovedSpend(userId: string, planHash: string): Promise<SpendAuthorization | null> {
      if (!userId || !planHash) return null
      const row = await rows.findUnused('spend', userId, planHash, new Date(now()).toISOString())
      if (!row || row.kind !== 'spend' || row.userId !== userId || row.subject !== planHash || row.usedAt) return null
      if (!(Date.parse(row.expiresAt) > now())) return null
      const doc = row.doc as unknown as SpendAuthorization
      return doc && doc.approvedBy === userId && doc.planHash === planHash ? { ...doc } : null
    },

    /** Non-consuming: issued by this host (signature matches for publish), unexpired. Used or unused. For verifiers that run AFTER the tool layer consumed. */
    async wasIssued(kind: ApprovalKind, doc: ApprovalDoc): Promise<boolean> {
      const d = doc as unknown as Record<string, unknown>
      if (!d || typeof d.approvedBy !== 'string') return false
      const row = await rows.get(kind, docHashOf(kind, d))
      if (!row || row.userId !== d.approvedBy) return false
      if (kind === 'publish' && row.signature !== d.signature) return false
      return Date.parse(row.expiresAt) > now()
    },
  }
}
export type HostApprovalStore = ReturnType<typeof createApprovalStore>

/** TESTS AND LOCAL DEV ONLY. Not durable and not shared between processes; production uses the PostgREST store. */
export function createInMemoryApprovalRows(): ApprovalRowStore & { rows: Map<string, ApprovalRow> } {
  const rows = new Map<string, ApprovalRow>()
  const key = (k: ApprovalKind, h: string) => `${k}:${h}`
  return {
    rows,
    async insert(row) {
      const k = key(row.kind, row.docHash)
      if (rows.has(k)) return false
      rows.set(k, { ...row })
      return true
    },
    async get(kind, docHash) {
      const r = rows.get(key(kind, docHash))
      return r ? { ...r } : null
    },
    async findUnused(kind, userId, subject, nowIso) {
      const hits = [...rows.values()].filter((r) => r.kind === kind && r.userId === userId && r.subject === subject && !r.usedAt && Date.parse(r.expiresAt) > Date.parse(nowIso))
      hits.sort((a, b) => Date.parse(b.issuedAt) - Date.parse(a.issuedAt))
      return hits[0] ? { ...hits[0] } : null
    },
    async markUsed(kind, docHash, userId, nowIso, usedBy) {
      const r = rows.get(key(kind, docHash))
      if (!r || r.usedAt || r.userId !== userId || !(Date.parse(r.expiresAt) > Date.parse(nowIso))) return false
      r.usedAt = nowIso
      r.usedBy = usedBy
      return true
    },
  }
}
