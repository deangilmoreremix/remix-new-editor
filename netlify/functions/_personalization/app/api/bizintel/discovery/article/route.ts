import { NextRequest, NextResponse } from '../../../../../shims/next-server'
import { BrowserSsrfError, createSsrfGuard } from '../../../../../src/server/browserDiscovery'
import { rateLimit, rateLimit429 } from '../../../../../lib/rateLimit'
import { requireMotionStudioUser } from '../../../motion-studio/lib/auth'
import { discoverFeeds, readArticle } from '../../../../../src/server/bizintel/discovery/articleReader'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'
export const maxDuration = 30

/**
 * POST /api/bizintel/discovery/article  { url, mode: 'article' | 'feeds' }
 *   article -> readable text of one page (Readability);  feeds -> RSS/Atom feeds and blog links of a site.
 * The address is checked by the SSRF guard first, every fetch re-validates each redirect hop, robots.txt is
 * honoured, and size and time are capped. Public pages only; nothing is sent to the business.
 */
export async function POST(req: NextRequest) {
  const user = await requireMotionStudioUser(req)
  if (!user.ok) return user.response
  const limit = rateLimit(`bizintel-article:${user.userId}`, { windowMs: 60_000, max: 20 })
  if (!limit.allowed) return rateLimit429(limit.retryAfterMs)
  const body = await req.json().catch(() => ({}))
  const url = typeof body?.url === 'string' ? body.url.trim() : ''
  const mode = body?.mode === 'feeds' ? 'feeds' : 'article'
  if (!url || url.length > 2048) return NextResponse.json({ error: 'url is required', code: 'BAD_REQUEST' }, { status: 400 })
  try {
    await createSsrfGuard().validateNavigationTarget(/^[a-z][a-z0-9+.-]*:\/\//i.test(url) ? url : `https://${url}`)
  } catch (err) {
    if (err instanceof BrowserSsrfError) return NextResponse.json({ error: 'That address cannot be read. Use a public website.', code: 'URL_REJECTED' }, { status: 400 })
    return NextResponse.json({ error: 'The address could not be checked', code: 'BAD_REQUEST' }, { status: 400 })
  }
  const signal = AbortSignal.timeout(20_000)
  const result = mode === 'feeds' ? await discoverFeeds(url, { signal }) : await readArticle(url, { signal })
  return NextResponse.json(result)
}
