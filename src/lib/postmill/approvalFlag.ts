/**
 * Feature flag of the opt-in approval flow in the Social Publish modal. OFF by default: the existing publishing path is the
 * default and the rollback. Kept in its own tiny module so the modal can check it without loading the Postmill host.
 *   build-time: VITE_POSTMILL_APPROVAL_FLOW=1
 *   per browser (staged testing): localStorage `postmill_approval_flow` = '1'
 */
const FLAG_STORAGE_KEY = 'postmill_approval_flow'

export function isPostmillApprovalFlowEnabled(env: Record<string, unknown> = import.meta.env, storage?: Pick<Storage, 'getItem'> | null): boolean {
  if (String(env?.VITE_POSTMILL_APPROVAL_FLOW ?? '') === '1') return true
  try {
    const s = storage === undefined ? (typeof window !== 'undefined' ? window.localStorage : null) : storage
    return s?.getItem(FLAG_STORAGE_KEY) === '1'
  } catch {
    return false
  }
}
