import { NextRequest, NextResponse } from '../../../../shims/next-server'
import { cancelBeamJob } from '../../../../src/server/discoveryBeamClient'
import { validateBulkCampaign } from '../../../../src/server/finderContinuity/bulkCampaign'
import { mapRpcError, validateUuid } from '../../../../src/server/finderContinuity/validate'
import { readJson, withFinderUser } from '../../../../src/server/finderContinuity/withFinderUser'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

const ROUTE = '/api/personalization/bulk-campaigns'

/** GET: the caller's recent campaigns, or one campaign with every business: GET ?id=<uuid>. */
export async function GET(req: NextRequest) {
  return withFinderUser(req, ROUTE, { writes: false }, async ({ userId, supabase, log, correlationId }) => {
    const rawId = new URL(req.url).searchParams.get('id')
    const id = rawId === null ? null : validateUuid(rawId)
    if (rawId !== null && !id) {
      log('validate', 400, 'INVALID_ID', 'id must be a UUID')
      return NextResponse.json({ error: 'id must be a UUID' }, { status: 400 })
    }
    const { data, error } = id
      ? await supabase.rpc('personalization_bulk_campaign_status', { p_clerk_user_id: userId, p_campaign_id: id })
      : await supabase.rpc('personalization_bulk_campaign_list', { p_clerk_user_id: userId })
    if (error) {
      const m = mapRpcError(error)
      log('db-read', m.status, m.code, error.message)
      return NextResponse.json({ error: m.message, code: m.code, correlationId }, { status: m.status })
    }
    if (id && !data) return NextResponse.json({ error: 'Not found' }, { status: 404 })
    log('db-read', 200)
    return NextResponse.json(id ? { ok: true, campaign: data } : { ok: true, campaigns: data ?? [] })
  })
}

/** POST: queue a campaign of 30 / 100 / 250 / 500 businesses. Signed-in users only. */
export async function POST(req: NextRequest) {
  return withFinderUser(req, ROUTE, { writes: true }, async ({ userId, supabase, log, correlationId }) => {
    const parsed = await readJson(req)
    if (!parsed.ok) {
      log('parse-body', 400, 'INVALID_JSON', 'Invalid JSON body')
      return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 })
    }
    const v = validateBulkCampaign(parsed.body)
    if (!v.ok) {
      log('validate', 400, 'INVALID_BODY', v.error)
      return NextResponse.json({ error: v.error }, { status: 400 })
    }
    const { data, error } = await supabase.rpc('personalization_bulk_campaign_create', {
      p_clerk_user_id: userId, p_tier: v.value.tier, p_depth: v.value.depth, p_items: v.value.businesses,
    })
    if (error) {
      const m = mapRpcError(error)
      log('db-create', m.status, m.code, error.message)
      const message = m.code === 'LIMIT_REACHED' ? 'You already have campaigns in progress. Wait for one to finish or cancel it first.' : m.message
      return NextResponse.json({ error: message, code: m.code, correlationId }, { status: m.status })
    }
    log('db-create', 200)
    return NextResponse.json({ ok: true, campaignId: data, queued: v.value.businesses.length, skipped: v.value.skipped })
  })
}

/** DELETE ?id=<uuid>: cancels whatever has not finished and stops the website reads that were running. */
export async function DELETE(req: NextRequest) {
  return withFinderUser(req, ROUTE, { writes: true }, async ({ userId, supabase, log, correlationId }) => {
    const id = validateUuid(new URL(req.url).searchParams.get('id'))
    if (!id) {
      log('validate', 400, 'INVALID_ID', 'id must be a UUID')
      return NextResponse.json({ error: 'id must be a UUID' }, { status: 400 })
    }
    const { data, error } = await supabase.rpc('personalization_bulk_campaign_cancel', { p_clerk_user_id: userId, p_campaign_id: id })
    if (error) {
      const m = mapRpcError(error)
      log('db-cancel', m.status, m.code, error.message)
      return NextResponse.json({ error: m.message, code: m.code, correlationId }, { status: m.status })
    }
    if (!data) return NextResponse.json({ error: 'Not found' }, { status: 404 })
    const jobIds = Array.isArray((data as { jobIds?: unknown }).jobIds) ? ((data as { jobIds: unknown[] }).jobIds.filter((j): j is string => typeof j === 'string')) : []
    // Best effort: the items are already cancelled, so a worker that cannot be reached only finishes its page early.
    await Promise.all(jobIds.slice(0, 10).map((j) => cancelBeamJob(j).catch(() => false)))
    log('db-cancel', 200)
    return NextResponse.json({ ok: true, stopped: jobIds.length, correlationId })
  })
}
