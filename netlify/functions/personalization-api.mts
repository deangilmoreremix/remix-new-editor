/**
 * Personalization + Lead Finder API (ported from OpenHiggsBolt).
 *
 * One Netlify Function (v2, web Request/Response) serves every route the
 * ported modal calls. The OpenHiggsBolt Next.js route handlers live
 * unchanged under ./_personalization/app/api/**; this file only dispatches
 * to them and supplies the request scope their `auth()` / `after()` shims
 * read (./_personalization/shims).
 *
 *   POST          /api/personalization/find-businesses
 *   GET|POST      /api/personalization/leads
 *   PATCH|DELETE  /api/personalization/leads/:id
 *   POST          /api/personalization/research-business
 *   GET|POST      /api/personalization/discover-assets
 *   GET           /api/personalization/discover-assets/status
 *   POST          /api/personalization/discover-assets/cancel
 *   POST          /api/personalization/image-analyze | image-edit | image-smart-edit | download-image
 *   GET|POST|DELETE /api/personalization/project
 *   POST          /api/personalization/record
 *   POST          /api/personalization/persist-edited-asset
 *   GET|POST|DELETE /api/personalization/saved-searches  (Lead Finder: remembered searches; needs the finder_continuity migration)
 *   GET|PUT|DELETE /api/personalization/bulk-approvals  (what a person approved or chose per business in a bulk run, revision-checked; needs the personalization_bulk_approvals migration)
 *   GET|POST|DELETE /api/personalization/business-profiles  (saved businesses + their discovery profiles, per signed-in user; needs the personalization_business_profiles migration)
 *   GET|POST|DELETE /api/personalization/bulk-campaigns  (server-side bulk discovery queue, 30/100/250/500; needs the personalization_bulk_campaigns migration and the bulk-campaign-drain scheduled function)
 *   GET|POST|DELETE /api/personalization/lead-feedback   (Lead Finder: "not a fit" feedback that keeps leads out of later results)
 *   GET           /api/personalization/provider-status   (which discovery providers are configured)
 *   POST          /api/personalization/enrich-business (contact details from a business's own website)
 *   POST          /api/personalization/resolve-website  (find a business's own site from its OSM listing)
 *   GET           /api/media/remote            (same-origin proxy for remote preview videos)
 *   POST          /api/demo/discover           (anonymous "Find My Brand")
 *   POST          /api/demo/download-image     (public image proxy for signed-out background removal)
 *   POST          /api/proxy/openai-enhance    (prompt personalizer / enhance text)
 *   POST          /api/proxy/thumbnail-generate (Social Publish thumbnails: OpenAI Images 2.6)
 *   GET|POST      /api/api/v1/*                (OpenHiggsBolt MuAPI proxy: generation submit + poll)
 *   GET|POST      /api/v1/upload_file          (OpenHiggsBolt MuAPI upload + durable originals)
 *   GET           /api/media/shotcraft/:key    (motion-template preview clips)
 *   POST          /api/video/record            (generated-video history; needs the generated_videos migration)
 */
import './_personalization/shims/env'
import { requestContext } from './_personalization/shims/requestContext'
import { NextRequest, NextResponse } from './_personalization/shims/next-server'
import { actorMayUseRoute, looksLikeActorToken, verifyActorRequest } from './_shared/postmillActorAuth.js'

// Netlify Functions v2 types, inlined to avoid a dependency for two shapes.
type Context = { waitUntil?: (promise: Promise<unknown>) => void }
type Config = { path: string | string[] }

import * as findBusinessesEnhance from './_personalization/app/api/personalization/find-businesses/enhance/route'
import * as findBusinesses from './_personalization/app/api/personalization/find-businesses/route'
import * as leads from './_personalization/app/api/personalization/leads/route'
import * as leadById from './_personalization/app/api/personalization/leads/[id]/route'
import * as researchBusiness from './_personalization/app/api/personalization/research-business/route'
import * as discoverAssets from './_personalization/app/api/personalization/discover-assets/route'
import * as discoverAssetsStatus from './_personalization/app/api/personalization/discover-assets/status/route'
import * as discoverAssetsCancel from './_personalization/app/api/personalization/discover-assets/cancel/route'
import * as imageAnalyze from './_personalization/app/api/personalization/image-analyze/route'
import * as imageEdit from './_personalization/app/api/personalization/image-edit/route'
import * as imageSmartEdit from './_personalization/app/api/personalization/image-smart-edit/route'
import * as downloadImage from './_personalization/app/api/personalization/download-image/route'
import * as project from './_personalization/app/api/personalization/project/route'
import * as record from './_personalization/app/api/personalization/record/route'
import * as demoDiscover from './_personalization/app/api/demo/discover/route'
import * as demoDownloadImage from './_personalization/app/api/demo/download-image/route'
import * as persistEditedAsset from './_personalization/app/api/personalization/persist-edited-asset/route'
import * as leadFeedback from './_personalization/app/api/personalization/lead-feedback/route'
import * as businessProfiles from './_personalization/app/api/personalization/business-profiles/route'
import * as bulkCampaigns from './_personalization/app/api/personalization/bulk-campaigns/route'
import * as bulkApprovals from './_personalization/app/api/personalization/bulk-approvals/route'
import * as savedSearches from './_personalization/app/api/personalization/saved-searches/route'
import * as providerStatus from './_personalization/app/api/personalization/provider-status/route'
import * as openaiEnhance from './_personalization/extra/openaiEnhance'
import * as thumbnailGenerate from './_personalization/app/api/proxy/thumbnail-generate/route'
import * as muapiProxy from './_personalization/app/api/api/v1/[[...path]]/route.js'
import * as muapiUploadFile from './_personalization/app/api/v1/upload_file/route'
import * as resolveWebsite from './_personalization/app/api/personalization/resolve-website/route'
import * as enrichBusiness from './_personalization/app/api/personalization/enrich-business/route'
import * as videoRecord from './_personalization/app/api/video/record/route'
import * as remoteMedia from './_personalization/app/api/media/remote/route'
import * as shotcraftMedia from './_personalization/app/api/media/shotcraft/[styleKey]/route'
import * as motionDirector from './_personalization/app/api/motion-studio/director/route'
import * as motionCapture from './_personalization/app/api/motion-studio/capture/route'
import * as motionCaptureStatus from './_personalization/app/api/motion-studio/capture/status/route'
import * as outreachSiteShot from './_personalization/app/api/outreach/site-shot/route'

type RouteParams = Record<string, string | string[]>
type Handler = (req: NextRequest, ctx?: { params: Promise<RouteParams> }) => Promise<Response> | Response
type RouteModule = Partial<Record<'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE', Handler>>

const STATIC_ROUTES: Record<string, RouteModule> = {
  '/api/personalization/find-businesses': findBusinesses as RouteModule,
  '/api/personalization/find-businesses/enhance': findBusinessesEnhance as unknown as RouteModule,
  '/api/personalization/leads': leads as RouteModule,
  '/api/personalization/research-business': researchBusiness as RouteModule,
  '/api/personalization/discover-assets': discoverAssets as RouteModule,
  '/api/personalization/discover-assets/status': discoverAssetsStatus as RouteModule,
  '/api/personalization/discover-assets/cancel': discoverAssetsCancel as RouteModule,
  '/api/personalization/image-analyze': imageAnalyze as RouteModule,
  '/api/personalization/image-edit': imageEdit as RouteModule,
  '/api/personalization/image-smart-edit': imageSmartEdit as RouteModule,
  '/api/personalization/download-image': downloadImage as RouteModule,
  '/api/personalization/project': project as RouteModule,
  '/api/personalization/record': record as RouteModule,
  '/api/personalization/persist-edited-asset': persistEditedAsset as unknown as RouteModule,
  '/api/personalization/lead-feedback': leadFeedback as unknown as RouteModule,
  '/api/personalization/saved-searches': savedSearches as unknown as RouteModule,
  '/api/personalization/business-profiles': businessProfiles as unknown as RouteModule,
  '/api/personalization/bulk-campaigns': bulkCampaigns as unknown as RouteModule,
  '/api/personalization/bulk-approvals': bulkApprovals as unknown as RouteModule,
  '/api/personalization/provider-status': providerStatus as unknown as RouteModule,
  '/api/personalization/resolve-website': resolveWebsite as RouteModule,
  '/api/personalization/enrich-business': enrichBusiness as RouteModule,
  '/api/media/remote': remoteMedia as RouteModule,
  '/api/video/record': videoRecord as RouteModule,
  '/api/demo/discover': demoDiscover as RouteModule,
  '/api/demo/download-image': demoDownloadImage as RouteModule,
  '/api/proxy/openai-enhance': openaiEnhance as unknown as RouteModule,
  '/api/proxy/thumbnail-generate': thumbnailGenerate as unknown as RouteModule,
  '/api/v1/upload_file': muapiUploadFile as unknown as RouteModule,
  // Motion Director (ported from OpenHiggsBolt app/api/motion-studio).
  '/api/motion-studio/director': motionDirector as unknown as RouteModule,
  '/api/motion-studio/capture': motionCapture as unknown as RouteModule,
  '/api/motion-studio/capture/status': motionCaptureStatus as unknown as RouteModule,
  '/api/outreach/site-shot': outreachSiteShot as unknown as RouteModule,
}

function resolve(pathname: string): { mod: RouteModule; params: RouteParams } | null {
  const path = pathname.replace(/\/+$/, '') || '/'
  if (STATIC_ROUTES[path]) return { mod: STATIC_ROUTES[path], params: {} }
  // OpenHiggsBolt's MuAPI proxy: /api/api/v1/<path…> → api.muapi.ai/api/v1/<path…>
  const muapi = /^\/api\/api\/v1(?:\/(.*))?$/.exec(path)
  if (muapi) {
    const segments = (muapi[1] || '').split('/').filter(Boolean).map((s) => decodeURIComponent(s))
    return { mod: muapiProxy as unknown as RouteModule, params: { path: segments } }
  }
  const shotcraft = /^\/api\/media\/shotcraft\/([^/]+)$/.exec(path)
  if (shotcraft) return { mod: shotcraftMedia as unknown as RouteModule, params: { styleKey: decodeURIComponent(shotcraft[1]) } }
  const lead = /^\/api\/personalization\/leads\/([^/]+)$/.exec(path)
  if (lead) return { mod: leadById as RouteModule, params: { id: decodeURIComponent(lead[1]) } }
  return null
}

/**
 * The ported routes key anonymous rate limits and anonymous discovery-job
 * ownership on the client IP, read from `x-real-ip` / `x-forwarded-for`.
 * Those headers can be supplied by the caller, so when Netlify provides the
 * connection IP it sets itself (`x-nf-client-connection-ip`), it replaces
 * both before any route sees the request.
 */
export function withTrustedClientIp(request: Request): Request {
  const trusted = request.headers.get('x-nf-client-connection-ip')?.trim()
  if (!trusted) return request
  const headers = new Headers(request.headers)
  headers.set('x-forwarded-for', trusted)
  headers.set('x-real-ip', trusted)
  const method = request.method.toUpperCase()
  return new Request(request.url, {
    method,
    headers,
    body: method === 'GET' || method === 'HEAD' ? undefined : request.body,
    // Required by Node's fetch when streaming a request body through.
    duplex: 'half',
  } as RequestInit)
}

export default async (request: Request, context: Context): Promise<Response> => {
  const url = new URL(request.url)
  const match = resolve(url.pathname)
  if (!match) return NextResponse.json({ error: 'Not found' }, { status: 404 })

  const method = request.method.toUpperCase() as keyof RouteModule
  const handler = match.mod[method]
  if (!handler) {
    const allow = (['GET', 'POST', 'PATCH', 'PUT', 'DELETE'] as const).filter((m) => match.mod[m]).join(', ')
    return NextResponse.json({ error: 'Method not allowed' }, { status: 405, headers: { Allow: allow } })
  }

  // The Postmill agent actor token (scope exactly ['agent']) is honoured on three read routes only (ACTOR_READ_ROUTES); on any other route
  // it is not looked at, so auth() below fails to verify it as a Clerk session and the caller is signed out.
  let actorUserId: string | undefined
  const authorization = request.headers.get('authorization') ?? ''
  if (/^Bearer\s/i.test(authorization) && looksLikeActorToken(authorization.replace(/^Bearer\s+/i, '').trim()) && actorMayUseRoute(method, url.pathname)) {
    const v = await verifyActorRequest(authorization)
    if (!v.ok) return NextResponse.json({ error: v.status === 401 ? 'UNAUTHENTICATED' : 'FORBIDDEN', code: v.code }, { status: [401, 403, 502, 503].includes(v.status) ? v.status : 401 })
    actorUserId = v.userId
  }

  const req = new NextRequest(withTrustedClientIp(request))
  return requestContext.run(
    { request: req, actorUserId, waitUntil: (p) => context?.waitUntil?.(p) },
    async () => {
      try {
        return await handler(req, { params: Promise.resolve(match.params) })
      } catch (err) {
        console.error('[personalization-api] unhandled error:', (err as Error)?.message || err)
        return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
      }
    },
  )
}

export const config: Config = {
  path: [
    '/api/personalization/*',
    '/api/demo/discover',
    '/api/demo/download-image',
    '/api/video/record',
    '/api/proxy/openai-enhance',
    '/api/proxy/thumbnail-generate',
    '/api/api/v1/*',
    '/api/v1/upload_file',
    '/api/media/shotcraft/*',
    '/api/media/remote',
    '/api/motion-studio/*',
    // Only site-shot lives here; /api/outreach/campaigns is agent-read-api.js.
    '/api/outreach/site-shot',
  ],
}
