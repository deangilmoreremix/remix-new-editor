import { createHash } from 'node:crypto'
import { NextRequest, NextResponse } from '../../../../shims/next-server'
import { businessProfileFromRow, mapRpcError, validateBusinessProfile } from '../../../../src/server/finderContinuity/validate'
import { readJson, withFinderUser } from '../../../../src/server/finderContinuity/withFinderUser'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

const ROUTE = '/api/personalization/business-profiles'

/** An opaque, one-way tag for the signed-in account. The browser keeps it to tell whose saved businesses are on this device; it is not the account id. */
const ownerTag = (userId: string): string => createHash('sha256').update(`pz-owner:${userId}`).digest('hex').slice(0, 24)

/** The caller's saved businesses and their discovery profiles (newest first, at most 200). */
export async function GET(req: NextRequest) {
  return withFinderUser(req, ROUTE, { writes: false }, async ({ userId, supabase, log, correlationId }) => {
    const { data, error } = await supabase.rpc('personalization_business_profiles_list', { p_clerk_user_id: userId })
    if (error) {
      const m = mapRpcError(error)
      log('db-list', m.status, m.code, error.message)
      return NextResponse.json({ error: m.message, code: m.code, correlationId }, { status: m.status })
    }
    log('db-list', 200)
    const rows = Array.isArray(data) ? (data as Record<string, unknown>[]) : []
    return NextResponse.json({ ok: true, owner: ownerTag(userId), profiles: rows.map(businessProfileFromRow) })
  })
}

/** Saves one business by its client id. A save older than the stored one is ignored (last write wins). */
export async function POST(req: NextRequest) {
  return withFinderUser(req, ROUTE, { writes: true }, async ({ userId, supabase, log, correlationId }) => {
    const parsed = await readJson(req)
    if (!parsed.ok) {
      log('parse-body', 400, 'INVALID_JSON', 'Invalid JSON body')
      return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 })
    }
    const v = validateBusinessProfile(parsed.body)
    if (!v.ok) {
      log('validate', 400, 'INVALID_BODY', v.error)
      return NextResponse.json({ error: v.error }, { status: 400 })
    }
    const { data, error } = await supabase.rpc('personalization_business_profiles_upsert', {
      p_clerk_user_id: userId, p_client_id: v.value.clientId, p_host: v.value.host,
      p_client: v.value.client, p_saved_profile: v.value.savedProfile,
      p_schema_version: 1, p_client_updated_at: v.value.clientUpdatedAt,
    })
    if (error) {
      const m = mapRpcError(error)
      log('db-save', m.status, m.code, error.message)
      return NextResponse.json({ error: m.message, code: m.code, correlationId }, { status: m.status })
    }
    log('db-save', 200)
    return NextResponse.json({ ok: true, profile: data ? businessProfileFromRow(data as Record<string, unknown>) : null })
  })
}

/** Deletes one saved business: DELETE ?clientId=<id>. */
export async function DELETE(req: NextRequest) {
  return withFinderUser(req, ROUTE, { writes: true }, async ({ userId, supabase, log }) => {
    const clientId = new URL(req.url).searchParams.get('clientId')
    if (!clientId || clientId.length > 80 || /[\u0000-\u001f\u007f]/.test(clientId)) {
      log('validate', 400, 'INVALID_ID', 'clientId is required')
      return NextResponse.json({ error: 'clientId is required (max 80 characters)' }, { status: 400 })
    }
    const { data, error } = await supabase.rpc('personalization_business_profiles_delete', { p_clerk_user_id: userId, p_client_id: clientId })
    if (error) {
      const m = mapRpcError(error)
      log('db-delete', m.status, m.code, error.message)
      return NextResponse.json({ error: m.message, code: m.code }, { status: m.status })
    }
    log('db-delete', data ? 200 : 404, data ? undefined : 'NOT_FOUND')
    return data ? NextResponse.json({ ok: true }) : NextResponse.json({ error: 'Not found' }, { status: 404 })
  })
}
