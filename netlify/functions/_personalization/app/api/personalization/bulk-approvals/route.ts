import { createHash } from 'node:crypto'
import { NextRequest, NextResponse } from '../../../../shims/next-server'
import { mapRpcError } from '../../../../src/server/finderContinuity/validate'
import { approvalFromRow, cleanHost, outcomesFromRpc, validateApprovalWrites } from '../../../../src/server/finderContinuity/bulkApprovals'
import { readJson, withFinderUser } from '../../../../src/server/finderContinuity/withFinderUser'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

const ROUTE = '/api/personalization/bulk-approvals'

/** An opaque, one-way tag for the signed-in account. The browser keeps it to tell whose approvals are on this device; it is not the account id. */
const ownerTag = (userId: string): string => createHash('sha256').update(`pz-owner:${userId}`).digest('hex').slice(0, 24)

/** Everything this user approved or chose in bulk runs, newest first (at most 600 businesses). */
export async function GET(req: NextRequest) {
  return withFinderUser(req, ROUTE, { writes: false }, async ({ userId, supabase, log, correlationId }) => {
    const { data, error } = await supabase.rpc('personalization_bulk_approvals_list', { p_clerk_user_id: userId })
    if (error) {
      const m = mapRpcError(error)
      log('db-list', m.status, m.code, error.message)
      return NextResponse.json({ error: m.message, code: m.code, correlationId }, { status: m.status })
    }
    log('db-list', 200)
    const rows = Array.isArray(data) ? (data as Record<string, unknown>[]) : []
    return NextResponse.json({ ok: true, owner: ownerTag(userId), approvals: rows.map(approvalFromRow) })
  })
}

/**
 * Saves up to 100 businesses' approvals in one call (a campaign-wide approval is one call). Each business is checked
 * against the revision the caller last saw: a stale write is NOT stored and comes back as a conflict with the current
 * approval, so a tab or device that is behind can never replace a newer decision.
 */
export async function PUT(req: NextRequest) {
  return withFinderUser(req, ROUTE, { writes: true }, async ({ userId, supabase, log, correlationId }) => {
    const parsed = await readJson(req)
    if (!parsed.ok) {
      log('parse-body', 400, 'INVALID_JSON', 'Invalid JSON body')
      return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 })
    }
    const v = validateApprovalWrites(parsed.body)
    if (!v.ok) {
      log('validate', 400, 'INVALID_BODY', v.error)
      return NextResponse.json({ error: v.error }, { status: 400 })
    }
    const { data, error } = await supabase.rpc('personalization_bulk_approvals_put_many', { p_clerk_user_id: userId, p_items: v.value })
    if (error) {
      const m = mapRpcError(error)
      log('db-save', m.status, m.code, error.message)
      return NextResponse.json({ error: m.message, code: m.code, correlationId }, { status: m.status })
    }
    const results = outcomesFromRpc(data)
    // The database answers once per approval sent. Anything else (a null, a short list) is not evidence that anything was stored.
    if (!Array.isArray(data) || results.length !== v.value.length) {
      log('db-save', 502, 'BAD_RPC_RESULT', 'unexpected result from personalization_bulk_approvals_put_many')
      return NextResponse.json({ error: 'The approvals could not be confirmed as saved. Try again.', code: 'BAD_RPC_RESULT', correlationId }, { status: 502 })
    }
    const conflicts = results.filter((r) => r.result === 'conflict').length
    log('db-save', 200, conflicts ? 'REVISION_CONFLICT' : undefined)
    return NextResponse.json({ ok: conflicts === 0, conflicts, results })
  })
}

/** Removes one business's stored approval: DELETE ?host=<host>&revision=<the revision you last saw>. */
export async function DELETE(req: NextRequest) {
  return withFinderUser(req, ROUTE, { writes: true }, async ({ userId, supabase, log }) => {
    const url = new URL(req.url)
    const host = cleanHost(url.searchParams.get('host'))
    // A missing revision is NOT revision 0: Number(null) is 0, which would let a delete without the guard through.
    const rawRevision = url.searchParams.get('revision')
    const revision = rawRevision === null || rawRevision.trim() === '' ? Number.NaN : Number(rawRevision)
    if (!host || !Number.isInteger(revision) || revision < 0) {
      log('validate', 400, 'INVALID_ID', 'host and revision are required')
      return NextResponse.json({ error: 'host and a whole-number revision are required' }, { status: 400 })
    }
    const { data, error } = await supabase.rpc('personalization_bulk_approvals_delete', { p_clerk_user_id: userId, p_host: host, p_expected_revision: revision })
    if (error) {
      const m = mapRpcError(error)
      log('db-delete', m.status, m.code, error.message)
      return NextResponse.json({ error: m.message, code: m.code }, { status: m.status })
    }
    if (data === 'ok') { log('db-delete', 200); return NextResponse.json({ ok: true }) }
    if (data === 'conflict') { log('db-delete', 409, 'REVISION_CONFLICT'); return NextResponse.json({ error: 'This approval changed on another device. Reload it first.', code: 'REVISION_CONFLICT' }, { status: 409 }) }
    log('db-delete', 404, 'NOT_FOUND')
    return NextResponse.json({ error: 'Not found' }, { status: 404 })
  })
}
