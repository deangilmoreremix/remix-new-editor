import { hashArgs } from './hygiene';
import type { ApprovalStore, PublishApproval, SpendAuthorization } from './types';

type Doc = SpendAuthorization | PublishApproval;

/**
 * Single-process approval store for tests and local development. NOT durable and NOT shared between processes: production needs
 * a store backed by the same database the approval UI writes to, with an atomic "mark used".
 *
 * `issue` is what the host's approval UI calls after the person clicked approve; the returned document is what the host puts in
 * the run's trusted request context (`publishApproval` / `spendAuthorization`).
 */
export function createInMemoryApprovalStore(now: () => number = Date.now): ApprovalStore & {
  issue<T extends Doc>(kind: 'spend' | 'publish', doc: T): T;
  isUsed(kind: 'spend' | 'publish', doc: Doc): boolean;
} {
  const issued = new Map<string, { doc: Doc; used: boolean }>();
  const keyOf = (kind: string, doc: Doc) => `${kind}:${hashArgs(doc)}`;
  return {
    issue(kind, doc) { issued.set(keyOf(kind, doc), { doc, used: false }); return doc; },
    isUsed: (kind, doc) => issued.get(keyOf(kind, doc))?.used ?? false,
    async consume(kind, doc) {
      // Keyed by the document's content: a forged or altered copy has no entry, so it is not redeemable.
      const entry = issued.get(keyOf(kind, doc));
      if (!entry || entry.used) return false;
      if (Date.parse(entry.doc.expiresAt) <= now()) return false;
      entry.used = true; // single-threaded: check and set are atomic here
      return true;
    },
  };
}
