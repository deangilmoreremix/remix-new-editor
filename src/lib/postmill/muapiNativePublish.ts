/**
 * PORT-FIX-01: Publish Now for a `muapi-<platform>` channel chosen in the SmartSocial composer.
 *
 * Postmill never publishes these channels itself (the provider is planning-only). When the person approves the post in the SmartVideo
 * approval dialog (the existing `publish.request` bridge flow and the existing host-signed approval), THIS host publishes it through its
 * existing MuAPI adapter with the person's own key, and only then answers the bridge with the approval, so Postmill can RECORD that the post
 * went out. Nothing is scheduled, retried or sent without that click. The answer is `failed` (with MuAPI's reason) if MuAPI did not publish.
 *
 * Trust: the account is found by recomputing the Postmill row id (`channelRowId`) over THIS customer's own MuAPI accounts, so a request that
 * names an integration that is not one of their usable accounts of that platform is refused; the MuAPI approval is signed by the same
 * authenticated user (host-core `approve_publish`) and consumed once by the MuAPI gate.
 */
import { channelRowId } from '../../../services/postmill/muapi/src/publish/channelRows'
import { muapiPlatformOf, muapiMediaKindOf, MUAPI_PLATFORM_RULES } from '../../../services/postmill/muapi/src/publish/muapiPublish'
import type { PublishContent, PublishApproval, PublishNowResult } from '../../../services/postmill/muapi/src/publish/types'

export interface MuapiNativeRequest {
  content: { provider?: unknown; organizationId?: unknown; integrationId?: unknown; postId?: unknown; content?: unknown; media?: unknown; settings?: unknown; tenantId?: unknown }
}

export interface MuapiNativeDeps {
  hostApp: string
  userId: string | null
  discoverChannels(signal?: AbortSignal): Promise<{ status: string; accounts: Array<{ id: string; platform: string; name?: string; usable: boolean }> }>
  approvePublish(content: Record<string, unknown>): Promise<{ approval: PublishApproval }>
  publishApproved(content: PublishContent, approval: PublishApproval, signal?: AbortSignal): Promise<PublishNowResult>
}

export type MuapiNativeOutcome = { ok: true; summary: string } | { ok: false; code: string; message: string }

const plain = (html: unknown): string =>
  String(html ?? '').replace(/<br\s*\/?>/gi, '\n').replace(/<\/p>\s*<p>/gi, '\n\n').replace(/<[^>]*>/g, '').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').trim()

const fail = (code: string, message: string): MuapiNativeOutcome => ({ ok: false, code, message })

export async function publishMuapiNative(req: MuapiNativeRequest, deps: MuapiNativeDeps, signal?: AbortSignal): Promise<MuapiNativeOutcome> {
  const c = req.content
  const platform = muapiPlatformOf(c.provider)
  if (!platform) return fail('muapi_wrong_provider', 'This channel is not a MuAPI channel.')
  if (!deps.userId) return fail('not_signed_in', 'Sign in to publish.')
  if (typeof c.integrationId !== 'string' || typeof c.postId !== 'string') return fail('content_invalid', 'The post is incomplete.')
  const media = Array.isArray(c.media) ? (c.media as Array<{ path?: unknown }>) : []
  const mediaUrl = typeof media[0]?.path === 'string' ? (media[0].path as string) : ''
  const kind = muapiMediaKindOf(mediaUrl)
  if (media.length !== 1 || !kind || !MUAPI_PLATFORM_RULES[platform].media.includes(kind)) {
    return fail('media_not_allowed', `${MUAPI_PLATFORM_RULES[platform].label} needs exactly one ${MUAPI_PLATFORM_RULES[platform].media.join(' or ')} file.`)
  }

  // The account: one of THIS customer's usable MuAPI accounts of this platform whose Postmill row id is the integration in the request.
  const found = await deps.discoverChannels(signal)
  // With no key saved there is nothing to read: say that a key is needed and where it is added (the key lives in the SmartVideo app).
  if (found.status === 'no_key') return fail('accounts_unavailable', 'A MuAPI key is needed to publish here. Add your MuAPI key in the SmartVideo app (Settings, API keys), then try again. Nothing was published.')
  if (found.status !== 'ok') return fail('accounts_unavailable', 'Your connected MuAPI accounts could not be read, so nothing was published.')
  const account = found.accounts.find(
    (a) => a.platform === platform && channelRowId(a.id, { orgId: typeof c.organizationId === 'string' ? c.organizationId : undefined, hostApp: deps.hostApp }) === c.integrationId
  )
  if (!account) return fail('account_not_found', 'That channel is not one of your connected MuAPI accounts.')
  if (!account.usable) return fail('account_needs_reconnect', 'That account needs to be reconnected in SmartVideo before it can publish.')

  let settings: Record<string, unknown> = {}
  try {
    const parsed = typeof c.settings === 'string' ? JSON.parse(c.settings) : c.settings
    if (parsed && typeof parsed === 'object') settings = parsed as Record<string, unknown>
  } catch { /* settings stay empty */ }
  const text = plain(c.content)
  const title = typeof settings.title === 'string' && settings.title.trim() ? settings.title.trim() : text.split('\n')[0]?.slice(0, 100) || undefined
  const content: PublishContent = {
    tenantId: deps.userId,
    postId: c.postId,
    asset: { type: kind, url: mediaUrl },
    copy: { master: text, platforms: { [platform]: { caption: text, ...(title ? { title } : {}) } }, ...(title ? { title } : {}), description: text },
    destinations: [{ id: `${platform}:${account.id}`, platform, accountId: account.id, accountName: account.name, enabled: true, settings: {} }],
  }
  try {
    const { approval } = await deps.approvePublish(content as unknown as Record<string, unknown>)
    const result = await deps.publishApproved(content, approval, signal)
    const r = result.results.find((x) => x.accountId === account.id)
    if (r?.status === 'published') return { ok: true, summary: `Published to ${MUAPI_PLATFORM_RULES[platform].label}.` }
    if (r?.status === 'uncertain') return fail('publish_uncertain', 'MuAPI did not confirm the post. Check the platform before trying again.')
    return fail(r?.status === 'duplicate' ? 'already_published' : 'publish_failed', r?.error || r?.errors?.[0] || `MuAPI did not publish to ${MUAPI_PLATFORM_RULES[platform].label}.`)
  } catch (e) {
    return fail('publish_failed', e instanceof Error ? e.message.slice(0, 300) : 'MuAPI did not publish the post.')
  }
}
