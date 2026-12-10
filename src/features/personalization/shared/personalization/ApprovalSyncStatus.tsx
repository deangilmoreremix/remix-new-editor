/**
 * The line under the bulk list that says whether approvals are saved to the account, and the conflict prompt: when
 * another device approved the same business differently, both versions are shown and the person chooses. Nothing is
 * chosen for them and nothing is overwritten until they do.
 */
import type { ReactNode } from 'react'
import type { ApprovalConflict } from './bulkApprovalsSync'
import type { BusinessReview } from './bulkPrep'
import type { useBulkApprovals } from './useBulkApprovals'

type Approvals = ReturnType<typeof useBulkApprovals>
interface Props {
  approvals: Pick<Approvals, 'status' | 'error' | 'pending' | 'conflicts' | 'resolve' | 'syncNow'>
  nameOf: (host: string) => string
  colors: { cyan: string; muted: string; border: string; danger?: string }
}

const MESSAGE: Record<string, string> = {
  idle: '',
  syncing: 'Saving your approvals…',
  synced: 'Approvals saved to your account. They appear on your other devices.',
  signed_out: 'Approvals are kept in this browser only. Sign in to keep them across devices.',
  offline: 'You are offline. Approvals are saved here and will be sent when you are back online.',
  unavailable: 'Could not reach your account right now. Approvals are saved here and will be retried.',
  conflicts: 'Another device changed an approval. Choose which one to keep.',
  rejected: 'The server did not accept an approval.',
}

const describe = (r: BusinessReview, approved: boolean): string => {
  const photos = Object.keys(r.overrides ?? {}).length
  const bits = [approved || r.approvedSig ? `approved${r.approvedAt ? ` ${new Date(r.approvedAt).toLocaleString()}` : ''}` : 'not approved', photos ? `${photos} photo choice${photos === 1 ? '' : 's'}` : 'no photo changes']
  return bits.join(' · ')
}

function ConflictRow({ c, name, resolve, colors }: { c: ApprovalConflict; name: string; resolve: Approvals['resolve']; colors: Props['colors'] }): ReactNode {
  const btn = { fontSize: 10, padding: '2px 8px', border: `1px solid ${colors.border}`, background: 'transparent', color: colors.cyan, borderRadius: 4, cursor: 'pointer' } as const
  return (
    <li data-testid={`approval-conflict-${c.host}`} style={{ fontSize: 11, padding: '4px 0', borderTop: `1px solid ${colors.border}` }}>
      <strong>{name}</strong>
      <div style={{ fontSize: 10, color: colors.muted }}>This device: {describe(c.mine, Boolean(c.mine.approvedSig))}</div>
      <div style={{ fontSize: 10, color: colors.muted }}>
        {c.theirsDeleted ? 'The other device removed this approval.' : `Other device: ${describe(c.theirs, c.theirsApproved)}${c.theirsUpdatedAt ? `, saved ${new Date(c.theirsUpdatedAt).toLocaleString()}` : ''}`}
      </div>
      <div style={{ display: 'flex', gap: 6, marginTop: 2 }}>
        <button type="button" data-testid={`approval-keep-mine-${c.host}`} style={btn} onClick={() => resolve(c.host, 'mine')}>Keep this device’s</button>
        <button type="button" data-testid={`approval-use-theirs-${c.host}`} style={btn} onClick={() => resolve(c.host, 'theirs')}>{c.theirsDeleted ? 'Remove it here too' : 'Use the other device’s'}</button>
      </div>
    </li>
  )
}

export function ApprovalSyncStatus({ approvals, nameOf, colors }: Props) {
  const { status, error, pending, conflicts, resolve, syncNow } = approvals
  if (status === 'idle' && conflicts.length === 0) return null
  const text = status === 'rejected' && error ? error : MESSAGE[conflicts.length > 0 ? 'conflicts' : status] ?? ''
  return (
    <div data-testid="approval-sync" data-status={conflicts.length > 0 ? 'conflicts' : status} style={{ margin: '4px 0' }}>
      <span role="status" style={{ fontSize: 10, color: status === 'rejected' ? colors.danger ?? colors.muted : colors.muted }}>
        {text}{pending > 0 && status !== 'synced' && status !== 'signed_out' ? ` ${pending} waiting to send.` : ''}
      </span>{' '}
      {(status === 'offline' || status === 'unavailable' || status === 'rejected') && (
        <button type="button" data-testid="approval-retry" onClick={() => void syncNow()} style={{ fontSize: 10, background: 'transparent', border: 'none', color: colors.cyan, cursor: 'pointer', textDecoration: 'underline', padding: 0 }}>Try now</button>
      )}
      {conflicts.length > 0 && (
        <ul style={{ listStyle: 'none', margin: '4px 0 0', padding: 0 }}>
          {conflicts.map((c) => <ConflictRow key={c.host} c={c} name={nameOf(c.host)} resolve={resolve} colors={colors} />)}
        </ul>
      )}
    </div>
  )
}
