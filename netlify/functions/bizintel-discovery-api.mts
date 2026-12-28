/**
 * Business-intelligence discovery API (registry enrichment, article + feed reader).
 *
 *   POST /api/bizintel/discovery/registry  { name, website?, cik? }   Wikidata / GLEIF / SEC EDGAR facts for covered companies
 *   POST /api/bizintel/discovery/article   { url, mode: 'article' | 'feeds' }   readable text, or RSS/Atom feeds + blog links
 *
 * Reuses the route handlers synced from OpenHiggsBolt under ./_personalization (same auth, rate limit,
 * SSRF guard and robots.txt handling). Needs jsdom at runtime for the article reader (see netlify.toml
 * external_node_modules for this function).
 */
import './_personalization/shims/env'
import { requestContext } from './_personalization/shims/requestContext'
import { NextRequest, NextResponse } from './_personalization/shims/next-server'
import * as registry from './_personalization/app/api/bizintel/discovery/registry/route'
import * as article from './_personalization/app/api/bizintel/discovery/article/route'

type Context = { waitUntil?: (promise: Promise<unknown>) => void }
type Handler = (req: NextRequest, ctx: { params: Promise<Record<string, string>> }) => Promise<Response> | Response
const ROUTES: Record<string, { POST?: Handler }> = {
  '/api/bizintel/discovery/registry': registry as unknown as { POST: Handler },
  '/api/bizintel/discovery/article': article as unknown as { POST: Handler },
}

/** Netlify sets the real connection IP itself; callers must not be able to supply their own. */
function withTrustedClientIp(request: Request): Request {
  const trusted = request.headers.get('x-nf-client-connection-ip')?.trim()
  if (!trusted) return request
  const headers = new Headers(request.headers)
  headers.set('x-forwarded-for', trusted)
  headers.set('x-real-ip', trusted)
  const method = request.method.toUpperCase()
  return new Request(request.url, { method, headers, body: method === 'GET' || method === 'HEAD' ? undefined : request.body, duplex: 'half' } as RequestInit)
}

export default async (request: Request, context: Context): Promise<Response> => {
  const path = new URL(request.url).pathname.replace(/\/+$/, '')
  const route = ROUTES[path]
  if (!route) return NextResponse.json({ error: 'Not found' }, { status: 404 })
  if (request.method.toUpperCase() !== 'POST' || !route.POST) return NextResponse.json({ error: 'Method not allowed' }, { status: 405, headers: { Allow: 'POST' } })
  const req = new NextRequest(withTrustedClientIp(request))
  return requestContext.run({ request: req, waitUntil: (p) => context?.waitUntil?.(p) }, async () => {
    try {
      return await (route.POST as Handler)(req, { params: Promise.resolve({}) })
    } catch (err) {
      console.error('[bizintel-discovery-api] unhandled error:', (err as Error)?.message || err)
      return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
    }
  })
}

export const config = { path: ['/api/bizintel/discovery/registry', '/api/bizintel/discovery/article'] }
