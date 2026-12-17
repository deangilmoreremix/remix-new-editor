import { NextRequest, NextResponse } from '../../../../../shims/next-server'
import { rateLimit, rateLimit429 } from '../../../../../lib/rateLimit'
import { requireMotionStudioUser } from '../../../motion-studio/lib/auth'
import { lookupRegistries } from '../../../../../src/server/bizintel/discovery/registryProvider'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'
export const maxDuration = 30

/**
 * POST /api/bizintel/discovery/registry  { name, website?, cik? }  ->  RegistryResult
 * Public-registry facts (Wikidata, GLEIF, SEC EDGAR) for companies those registries cover. Fixed hosts, server
 * side, a miss is a normal 200 with notes. Nothing here contacts the business.
 */
export async function POST(req: NextRequest) {
  const user = await requireMotionStudioUser(req)
  if (!user.ok) return user.response
  const limit = rateLimit(`bizintel-registry:${user.userId}`, { windowMs: 60_000, max: 20 })
  if (!limit.allowed) return rateLimit429(limit.retryAfterMs)
  const body = await req.json().catch(() => ({}))
  const name = typeof body?.name === 'string' ? body.name.trim() : ''
  if (name.length < 3 || name.length > 120) return NextResponse.json({ error: 'name (3-120 characters) is required', code: 'BAD_REQUEST' }, { status: 400 })
  const website = typeof body?.website === 'string' ? body.website.trim().slice(0, 300) : undefined
  const cik = typeof body?.cik === 'string' || typeof body?.cik === 'number' ? String(body.cik).replace(/\D/g, '').slice(0, 10) : undefined
  return NextResponse.json(await lookupRegistries({ name, website, cik }))
}
