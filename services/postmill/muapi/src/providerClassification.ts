/**
 * SMARTVIDEO PROVIDER CLASSIFICATION (patch 0022): the one table that decides which upstream social provider may publish, and how.
 *
 * Pure data and pure functions, NO imports, so the very same file is carried verbatim into the Postmill backend (this path) and mirrored
 * for the SmartVideo host (services/postmill/muapi/src/providerClassification.ts). `muapi/test/nativePublishPatch.test.ts` fails if the
 * two copies drift. Nothing here reads the environment, and nothing in the environment can add to it: this is CODE, a reviewed change.
 *
 * One entry for every one of the 45 upstream social modules (`libraries/providers/<id>/src/v1/social.adapter.ts`). A spec
 * (`providerClassification.spec.ts`) fails if a module is missing or if upstream's own metadata (authType, capabilities, text limit)
 * contradicts an entry, so a new upstream provider can never appear unclassified after an upgrade.
 *
 * `verdict` is the only switch:
 *   enabled                 registered, connectable, publishes ONLY through SmartVideoNativePublishService with a host-signed approval.
 *   eligible-pending-tests  passes the eligibility rules on paper; not enabled until its hardening and fake-server tests exist.
 *   blocked                 needs a developer application (rule a) or MuAPI is the exclusive publisher.
 *   unsupported             fails an eligibility rule (b, c) that no code change here fixes; `rule` and `reason` say which.
 *
 * Eligibility rules (all must hold): (a) customer connects with a token, app password, bot token, instance credentials or automatic app
 * registration, with NO developer application registered by SmartVideo; (b) the credential is not an account password stored for reuse,
 * not a session cookie, and the flow never needs 2FA disabled; (c) the network surface is a fixed host, or an instance/site URL that goes
 * through the kernel SSRF-hardened path, proven by tests with hostile inputs; (d) every outward action (post, reply, comment, like,
 * delete) is behind the server-verified approval or disabled; (e) tests run locally against a fake server.
 */

export type ProviderRoute = 'muapi' | 'native'
export type ProviderAuthType = 'oauth1' | 'oauth2' | 'token' | 'direct'
export type ProviderVerdict = 'enabled' | 'eligible-pending-tests' | 'blocked' | 'unsupported'
/** Extra destination data that the approval hash must cover besides text, media and the account row. */
export type ProviderApprovalTarget = 'none' | 'telegram-chat'

export interface ProviderClassification {
  /** Upstream provider id (directory name under libraries/providers). */
  readonly id: string
  readonly label: string
  readonly route: ProviderRoute
  /** Upstream `setupDescriptor.authType`. */
  readonly auth: ProviderAuthType
  /** What the customer types or pastes (human text). */
  readonly credential: string
  /** The network would need SmartVideo (or the customer) to register a developer application. */
  readonly devApp: boolean
  /** The customer types an instance / site / homeserver URL (SSRF surface, rule c). */
  readonly instanceUrl: boolean
  readonly image: boolean
  readonly video: boolean
  /** Upstream capability `maxMedia`. */
  readonly maxMedia: number
  /** The adapter's literal `maxLength()`, or null when the limit comes from the instance or the account. */
  readonly maxLength: number | null
  /** Upstream capability `comments` (comments/replies exist on the network). */
  readonly comments: boolean
  /** The shared gate can approve a reply to an inbound comment for this provider. */
  readonly replyApproval: boolean
  readonly approvalTarget: ProviderApprovalTarget
  readonly verdict: ProviderVerdict
  /** Eligibility rule(s) that decide the verdict, e.g. 'b' or 'a'; empty for `enabled`. */
  readonly rule: string
  readonly reason: string
}

type Draft = Partial<ProviderClassification> & Pick<ProviderClassification, 'id' | 'label' | 'auth' | 'credential' | 'maxMedia' | 'maxLength' | 'comments' | 'verdict' | 'reason'>

const MUAPI_IDS = ['youtube', 'instagram', 'tiktok', 'facebook', 'linkedin', 'pinterest', 'threads', 'x'] as const

const entry = (d: Draft): ProviderClassification =>
  Object.freeze({
    route: (MUAPI_IDS as readonly string[]).includes(d.id) ? 'muapi' : 'native',
    devApp: false,
    instanceUrl: false,
    image: d.maxMedia > 0,
    video: false,
    replyApproval: false,
    approvalTarget: 'none',
    rule: '',
    ...d,
  } as ProviderClassification)

const dev = (id: string, label: string, auth: ProviderAuthType, credential: string, caps: { maxMedia: number; video: boolean; comments: boolean; maxLength: number | null }, reason?: string): ProviderClassification =>
  entry({
    id, label, auth, credential, devApp: true, ...caps, verdict: 'blocked', rule: 'a',
    reason: reason ?? `${label} needs an OAuth or developer application registered with the network (${credential}). SmartVideo registers none and the customer is not asked to.`,
  })

const muapi = (id: string, label: string, auth: ProviderAuthType, credential: string, caps: { maxMedia: number; video: boolean; comments: boolean; maxLength: number | null }): ProviderClassification =>
  dev(id, label, auth, credential, caps, `${label} publishes through MuAPI only (route muapi). The upstream native provider needs a developer application (${credential}), so it is never registered.`)

const MISSKEY_FAMILY_REASON =
  'Misskey-API family (Misskey, Sharkey): instance hostname and the instance\'s own MiAuth permission page (no developer app, no password, no app registration). Instance address shape, token binding to the stored instance, credential scrubbing, response and media bounds and the approval gate are enforced once in the shared base (patch 0024); proven against a local fake server only, never live.'

const MASTODON_FAMILY_REASON =
  'Mastodon-API family: instance hostname, automatic app registration on that server (no developer app). Instance address shape, credential scrubbing, response bounds and the approval gate are enforced once in the shared base (patch 0023); proven against a local fake instance only, never live.'

export const PROVIDER_CLASSIFICATION: readonly ProviderClassification[] = Object.freeze([
  // ---- enabled (native route, behind the one approval gate) ----
  entry({ id: 'bluesky', label: 'Bluesky', auth: 'direct', credential: 'handle + app password', maxMedia: 4, video: true, maxLength: 300, comments: true, verdict: 'enabled', reason: 'Fixed host (bsky.social), app password, approved-host fetch without redirects (patch 0009).' }),
  entry({ id: 'telegram', label: 'Telegram', auth: 'token', credential: "the customer's own BotFather bot token, then /connect <word> in the channel", maxMedia: 10, video: true, maxLength: 4096, comments: true, replyApproval: true, approvalTarget: 'telegram-chat', verdict: 'enabled', reason: 'Fixed host (api.telegram.org), customer-owned bot, token scrubbed everywhere, local upload containment (patches 0020, 0021).' }),
  entry({ id: 'mastodon', label: 'Mastodon', auth: 'direct', credential: 'instance hostname (automatic app registration)', instanceUrl: true, maxMedia: 4, video: true, maxLength: null, comments: true, verdict: 'enabled', reason: MASTODON_FAMILY_REASON }),
  entry({ id: 'gotosocial', label: 'GoToSocial', auth: 'direct', credential: 'instance hostname (automatic app registration)', instanceUrl: true, maxMedia: 4, video: true, maxLength: 5000, comments: true, verdict: 'enabled', reason: MASTODON_FAMILY_REASON }),
  entry({ id: 'akkoma', label: 'Akkoma', auth: 'direct', credential: 'instance hostname (automatic app registration)', instanceUrl: true, maxMedia: 4, video: true, maxLength: 5000, comments: true, verdict: 'enabled', reason: MASTODON_FAMILY_REASON }),
  entry({ id: 'friendica', label: 'Friendica', auth: 'direct', credential: 'instance hostname (automatic app registration)', instanceUrl: true, maxMedia: 4, video: true, maxLength: 5000, comments: true, verdict: 'enabled', reason: MASTODON_FAMILY_REASON }),

  // ---- eligible on paper, not enabled until hardened and tested (rules c-e) ----
  entry({ id: 'misskey', label: 'Misskey', auth: 'direct', credential: 'instance hostname (MiAuth permission page, no app)', instanceUrl: true, maxMedia: 16, video: true, maxLength: null, comments: true, verdict: 'enabled', reason: MISSKEY_FAMILY_REASON }),
  entry({ id: 'sharkey', label: 'Sharkey', auth: 'direct', credential: 'instance hostname (MiAuth permission page, no app)', instanceUrl: true, maxMedia: 16, video: true, maxLength: null, comments: true, verdict: 'enabled', reason: MISSKEY_FAMILY_REASON }),
  entry({ id: 'pixelfed', label: 'Pixelfed', auth: 'direct', credential: 'instance URL + access token', instanceUrl: true, maxMedia: 10, video: false, maxLength: 500, comments: false, verdict: 'enabled', reason: 'Instance URL (public https name, validated like the Mastodon family) plus an access token the customer creates in their own account settings: no developer app, no password. Token bound to the stored instance, scrubbed everywhere, image-only with bounded media, approval gate on every write (patch 0024); proven against a local fake instance only, never live.' }),
  entry({ id: 'wordpress', label: 'WordPress', auth: 'direct', credential: 'site URL + username + application password', instanceUrl: true, maxMedia: 10, video: true, maxLength: 100000, comments: true, verdict: 'enabled', reason: 'Site URL (public https name, optional plain sub-directory) plus the customer\'s own WordPress application password (revocable, never the account password): no developer app. The password is only used on the site it was connected to, scrubbed from every error and log, the featured image is a bounded image download, custom post types cannot change the request path, and the approval gate guards every write (patch 0024); proven against a local fake site only, never live.' }),
  entry({ id: 'matrix', label: 'Matrix', auth: 'direct', credential: 'homeserver URL + access token + room id', instanceUrl: true, maxMedia: 10, video: true, maxLength: 10000, comments: false, verdict: 'enabled', reason: 'Homeserver URL (public https name, validated like the Mastodon family), the customer\'s own access token and room id: no developer app, no password. The token has the full rights of its account (Matrix has no narrower token), so the connect steps recommend a dedicated account; it is only used on the stored homeserver and room, scrubbed everywhere, media is bounded, and the approval gate guards every write (patch 0024); proven against a local fake homeserver only, never live.' }),
  entry({ id: 'discourse', label: 'Discourse', auth: 'direct', credential: 'forum URL + admin-issued API key + API username', instanceUrl: true, maxMedia: 10, video: true, maxLength: 32000, comments: false, verdict: 'enabled', reason: 'Forum URL (public https name, validated like the Mastodon family) plus the customer\'s own Discourse API key and username: no developer app, no password. The connect steps ask for a single-user key with only the topic and upload scopes; the key is only used on the stored forum, scrubbed everywhere, uploads are bounded, replies are refused, and the approval gate guards every write (patch 0024); proven against a local fake forum only, never live.' }),
  entry({ id: 'devto', label: 'Dev.to', auth: 'direct', credential: 'API key from dev.to settings', maxMedia: 0, video: false, maxLength: 100000, comments: true, verdict: 'enabled', reason: 'Fixed host (dev.to) and the customer\'s own revocable API key: no developer app, no password. Text only (the cover image is an https link Dev.to fetches itself; nothing is uploaded from here). The key is sent only to dev.to, scrubbed from every error and log, reads are parameter-checked and bounded, comment replies and likes stay off (no upstream write route), and the approval gate guards the one write (patch 0024); proven against a local fake host only, never live.' }),
  entry({ id: 'hashnode', label: 'Hashnode', auth: 'direct', credential: 'personal access token', maxMedia: 0, video: false, maxLength: 10000, comments: true, verdict: 'enabled', reason: 'Fixed host (gql.hashnode.com) and the customer\'s own revocable personal access token: no developer app, no password. Text only (the cover is an https link Hashnode fetches itself; the upstream environment-variable upload path is not used). The token is sent only to Hashnode and scrubbed from every error and log, every value placed in the GraphQL query is shape-checked and escaped, comments and replies are refused, and the approval gate guards the one write (patch 0024); proven against a local fake host only, never live.' }),
  entry({ id: 'medium', label: 'Medium', auth: 'direct', credential: 'integration token', maxMedia: 0, video: false, maxLength: 100000, comments: false, verdict: 'enabled', reason: 'Fixed host (api.medium.com) and the customer\'s own revocable integration token: no developer app, no password. Text only. The token is sent only to Medium and scrubbed from every error and log; ids, tags and links are shape-checked, and the approval gate guards the one write (patch 0024); proven against a local fake host only, never live. Live-phase caveat: Medium has stopped issuing new integration tokens to some accounts, so a customer may be unable to connect at all (the connect steps say so).' }),
  entry({ id: 'line', label: 'LINE', auth: 'token', credential: 'channel access token of a LINE Messaging API channel the customer created', maxMedia: 4, video: true, maxLength: 5000, comments: false, verdict: 'enabled', reason: 'Fixed host (api.line.me) and the channel access token of a Messaging API channel the customer created (no SmartVideo app, no password). A post is a BROADCAST to every friend of that channel and counts per message on the customer\'s LINE plan; the connect steps and the approval gate say so. The platform LINE token is never used (refused in the adapter, Add Channel sends a workspace without its own channel token to Settings), media is an https link LINE fetches itself, the token is scrubbed everywhere, the chat-app push API is closed (line_comms_disabled), and the approval gate guards the write (patch 0024); proven against a local fake host only, never live.' }),

  // ---- unsupported: fails rule b or c, no change here fixes it ----
  entry({ id: 'peertube', label: 'PeerTube', auth: 'direct', credential: 'instance URL + account username and password', instanceUrl: true, maxMedia: 1, video: true, maxLength: 10000, comments: false, verdict: 'unsupported', rule: 'b', reason: 'Reviewed in patch 0024: the only login is the OAuth password grant (peertube/src/v1/social.adapter.ts line 140, grant_type password) and the account password is stored in the channel record and replayed on every publish (lines 40-62, 186). There is no token, app-password or OTP path upstream. Unlock: an upstream connect path that takes a customer-issued access token instead of a password.' }),
  entry({ id: 'lemmy', label: 'Lemmy', auth: 'direct', credential: 'instance URL + account username and password', instanceUrl: true, maxMedia: 1, video: false, maxLength: 10000, comments: false, verdict: 'unsupported', rule: 'b', reason: 'Reviewed in patch 0024: login is POST /api/v3/user/login with the account password (lemmy/src/v1/social.adapter.ts lines 195-198), and the password is stored and re-sent on every publish (lines 80, 241-249) with no 2FA field. There is no token path upstream. Unlock: an upstream connect path that stores only a customer-issued JWT and never the password.' }),
  entry({ id: 'listmonk', label: 'Listmonk', auth: 'direct', credential: 'instance URL + admin username and password', instanceUrl: true, maxMedia: 0, video: false, maxLength: 100000000, comments: false, verdict: 'unsupported', rule: 'b', reason: 'Reviewed in patch 0024: authenticates with HTTP Basic admin username and password (listmonk/src/v1/social.adapter.ts lines 169, 211, 239; the form field is a password, line 126), stores them, and a post creates and starts an email campaign to a mailing list, which is not a social post. The URL check also allows http, localhost and IP literals (lines 38, 116). Unlock: an upstream API-user token path (Authorization token header) and a stricter instance check; the campaign send would still need its own approval wording.' }),
  entry({ id: 'nostr', label: 'Nostr', auth: 'direct', credential: 'raw private key (nsec)', maxMedia: 0, video: false, maxLength: 100000, comments: false, verdict: 'unsupported', rule: 'b', reason: 'Reviewed in patch 0024: the connect form takes the raw hex private key (nostr/src/v1/social.adapter.ts lines 57-73), stores it encrypted (line 206) and decrypts it for every publish (lines 243, 276). A Nostr private key is the account identity forever and cannot be revoked. Unlock: an upstream remote-signer path (NIP-46 or NIP-07) so SmartVideo never holds the key.' }),
  entry({ id: 'moltbook', label: 'Moltbook', auth: 'direct', credential: 'auto-registered agent, claimed by the customer', maxMedia: 0, video: false, maxLength: 300, comments: false, verdict: 'unsupported', rule: 'e', reason: 'Reviewed in patch 0024: the credential is an agent API key issued by Moltbook (a bearer key, no password, moltbook/src/v1/social.adapter.ts lines 96-138), but connecting registers a new agent on the customer\'s behalf and waits for a claim URL (usesStagedConnectCode, lines 30, 76-95) against a service whose API and terms could not be verified from here; a fake server would only prove the shape this adapter assumes. Unlock: verify the service and its terms, then run the staged connect flow in a browser against a fake.' }),
  entry({ id: 'odysee', label: 'Odysee', auth: 'direct', credential: 'self-hosted LBRY daemon URL', instanceUrl: true, maxMedia: 1, video: true, maxLength: 10000, comments: false, verdict: 'unsupported', rule: 'c', reason: 'Reviewed in patch 0024: publishing goes through the customer\'s own LBRY daemon JSON-RPC, which reads the media from the daemon\'s local filesystem and has no authentication (odysee/src/v1/social.adapter.ts lines 17-29, 153, 277); plain http to loopback or LAN addresses is the normal setup (lines 40, 77) and works only if the operator sets SSRF_ALLOWED_PRIVATE_CIDRS, which must stay unset. Unlock: an upstream path to a public https gateway with its own token, not a private-network daemon.' }),
  entry({ id: 'skool', label: 'Skool', auth: 'direct', credential: 'browser session cookies via extension', maxMedia: 10, video: false, maxLength: 5000, comments: false, verdict: 'unsupported', rule: 'b', reason: 'Reviewed in patch 0024: the credential is the browser session cookies auth_token and client_id captured by an extension (skool/src/v1/social.adapter.ts lines 47-59, 131), stored encrypted (line 139) and sent as a Cookie header on every call (lines 168, 205). A session cookie is neither revocable on its own nor limited in scope. Unlock: an official Skool API token, which upstream does not use.' }),

  // ---- MuAPI platforms: route muapi, native provider blocked (developer application) ----
  muapi('youtube', 'YouTube', 'oauth2', 'OAuth client id and secret', { maxMedia: 1, video: true, comments: true, maxLength: 5000 }),
  muapi('instagram', 'Instagram', 'oauth2', 'Meta app id and secret (plus review)', { maxMedia: 10, video: true, comments: true, maxLength: null }),
  muapi('tiktok', 'TikTok', 'oauth2', 'client key and secret (plus app review)', { maxMedia: 1, video: true, comments: false, maxLength: 2000 }),
  muapi('facebook', 'Facebook', 'oauth2', 'Meta app id and secret (plus review)', { maxMedia: 10, video: true, comments: true, maxLength: 63206 }),
  muapi('linkedin', 'LinkedIn', 'oauth2', 'OAuth client id and secret', { maxMedia: 20, video: true, comments: true, maxLength: null }),
  muapi('pinterest', 'Pinterest', 'oauth2', 'app id and secret', { maxMedia: 5, video: true, comments: false, maxLength: 500 }),
  muapi('threads', 'Threads', 'oauth2', 'Threads app id and secret', { maxMedia: 10, video: true, comments: true, maxLength: 500 }),
  muapi('x', 'X', 'oauth1', 'OAuth1 consumer key and secret', { maxMedia: 4, video: true, comments: true, maxLength: null }),

  // ---- blocked: developer application (rule a) ----
  dev('instagram-standalone', 'Instagram (standalone)', 'oauth2', 'Meta Instagram app id and secret', { maxMedia: 10, video: true, comments: true, maxLength: 2200 }),
  dev('linkedin-page', 'LinkedIn Page', 'oauth2', 'OAuth client id and secret plus Community Management API', { maxMedia: 20, video: true, comments: true, maxLength: null }),
  dev('reddit', 'Reddit', 'oauth2', 'OAuth client id and secret', { maxMedia: 1, video: true, comments: true, maxLength: 10000 }),
  dev('gmb', 'Google Business Profile', 'oauth2', 'Google Cloud OAuth client plus Business Profile API access', { maxMedia: 1, video: false, comments: false, maxLength: 1500 }),
  dev('dribbble', 'Dribbble', 'oauth2', 'OAuth client id and secret', { maxMedia: 1, video: false, comments: false, maxLength: 40000 }),
  dev('discord', 'Discord', 'oauth2', 'OAuth client plus bot', { maxMedia: 10, video: false, comments: true, maxLength: 1980 }),
  dev('slack', 'Slack', 'oauth2', 'OAuth client plus bot scopes', { maxMedia: 10, video: false, comments: true, maxLength: 400000 }),
  dev('kick', 'Kick', 'oauth2', 'OAuth client', { maxMedia: 0, video: false, comments: false, maxLength: 500 }),
  dev('twitch', 'Twitch', 'oauth2', 'OAuth client', { maxMedia: 0, video: false, comments: false, maxLength: 500 }),
  dev('tumblr', 'Tumblr', 'oauth2', 'OAuth consumer key and secret', { maxMedia: 10, video: true, comments: false, maxLength: 4096 }),
  dev('vk', 'VK', 'oauth2', 'VK ID application id (PKCE)', { maxMedia: 10, video: true, comments: false, maxLength: 2048 }),
  dev('whop', 'Whop', 'oauth2', 'OAuth client id (PKCE)', { maxMedia: 0, video: false, comments: false, maxLength: 50000 }),
  dev('mewe', 'MeWe', 'oauth2', 'OAuth app id and key (developer approval is manual)', { maxMedia: 10, video: true, comments: false, maxLength: 63206 }),
  dev('wrapcast', 'Warpcast (Farcaster)', 'token', 'Neynar client id and API key (a Neynar developer account)', { maxMedia: 4, video: false, comments: false, maxLength: 800 }),
])

const BY_ID: ReadonlyMap<string, ProviderClassification> = new Map(PROVIDER_CLASSIFICATION.map((e) => [e.id, e]))

export const classificationOf = (providerId: unknown): ProviderClassification | undefined =>
  typeof providerId === 'string' ? BY_ID.get(providerId) : undefined

/** Ids that may register and publish natively, derived from the table (code, frozen at module load). */
export const enabledNativeProviderIds = (): readonly string[] =>
  Object.freeze(PROVIDER_CLASSIFICATION.filter((e) => e.route === 'native' && e.verdict === 'enabled').map((e) => e.id))

export const verdictCounts = (): Readonly<Record<ProviderVerdict, number>> => {
  const out: Record<ProviderVerdict, number> = { enabled: 0, 'eligible-pending-tests': 0, blocked: 0, unsupported: 0 }
  for (const e of PROVIDER_CLASSIFICATION) out[e.verdict]++
  return Object.freeze(out)
}

/**
 * Deployment narrowing (SMARTVIDEO_ALLOWED_SOCIAL_PROVIDERS): empty or blank = the table's enabled set; non-empty = the intersection of the
 * table's enabled set and the listed ids. An id the table does not enable is IGNORED here, so the value can never widen anything.
 */
export const parseAllowedSocialProviders = (raw: string | undefined | null): string[] =>
  (raw ?? '').split(',').map((x) => x.trim()).filter(Boolean)

export const registerableSocialProviderIds = (raw?: string | null): readonly string[] => {
  const enabled = enabledNativeProviderIds()
  const listed = parseAllowedSocialProviders(raw)
  return Object.freeze(listed.length === 0 ? [...enabled] : enabled.filter((id) => listed.includes(id)))
}

/** What a connected account looks like to the capability function (the channel row's own flags). */
export interface ProviderConnectionState {
  disabled?: boolean | null
  refreshNeeded?: boolean | null
  inBetweenSteps?: boolean | null
  deletedAt?: unknown
}

export type ProviderConnectionStatus = 'not_connected' | 'connected' | 'needs_reconnect' | 'disabled'

export interface ProviderCapabilityView {
  id: string
  label: string
  /** Who publishes: MuAPI (the host app), the native approved route, or nobody. */
  publishRoute: 'muapi' | 'native-approved' | 'none'
  authentication: ProviderAuthType
  credential: string
  needsDeveloperApp: boolean
  /** Connectable from Add Channel here (only enabled native providers). */
  connectable: boolean
  media: { text: true; image: boolean; video: boolean; maxMedia: number; maxLength: number | null }
  comments: boolean
  replies: boolean
  verdict: ProviderVerdict
  rule: string
  reason: string
  connection: ProviderConnectionStatus
}

export const connectionStatusOf = (state?: ProviderConnectionState | null): ProviderConnectionStatus => {
  if (!state || state.deletedAt) return 'not_connected'
  if (state.disabled) return 'disabled'
  if (state.refreshNeeded || state.inBetweenSteps) return 'needs_reconnect'
  return 'connected'
}

/**
 * The ONE capability function. The Add Channel dialog filter, the integration list / schema agent tools, the composer channel filter
 * and the host read this; nothing builds a per-network description by hand. Unknown ids return null.
 * MuAPI rows describe the route only; their media rules come from the host's capability registry (muapi/src/publish/capabilities.ts).
 */
export const describeProviderCapability = (providerId: unknown, state?: ProviderConnectionState | null): ProviderCapabilityView | null => {
  const e = classificationOf(providerId)
  if (!e) return null
  const native = e.route === 'native' && e.verdict === 'enabled'
  return {
    id: e.id,
    label: e.label,
    publishRoute: e.route === 'muapi' ? 'muapi' : native ? 'native-approved' : 'none',
    authentication: e.auth,
    credential: e.credential,
    needsDeveloperApp: e.devApp,
    connectable: native,
    media: { text: true, image: e.image, video: e.video, maxMedia: e.maxMedia, maxLength: e.maxLength },
    comments: e.comments,
    replies: native && e.replyApproval,
    verdict: e.verdict,
    rule: e.rule,
    reason: e.reason,
    connection: connectionStatusOf(state),
  }
}
