/**
 * PORT-FIX-02 phase 2a (patch 0071): how a native ACTION approval crosses the SmartVideo <-> Postmill bridge WITHOUT a protocol change.
 * Pure and dependency-free (type imports only), so the very same file is carried VERBATIM into the Postmill frontend
 * (libraries/nestjs-libraries/src/smartvideo/publish/nativeActionWire.ts, created by patch 0071) and lives in the host
 * (services/postmill/muapi/src/publish/nativeActionWire.ts). `muapi/test/nativePublishPatch.test.ts` fails if the copies drift.
 *
 * Why this exists. The bridge (`bridge/src/protocol.ts`, carried by patches 0002 and 0009 and kept byte-identical to its Postmill copy)
 * validates `publish.request` and `publish.approval` strictly:
 *   - request content may only have the keys of a post (`v, tenantId, organizationId, provider, integrationId, postId, content, media, settings`);
 *   - an approval must have exactly the post-approval text fields plus a one-item `platforms` list, and no `targetId`.
 * An action approval has a remote `targetId` (and, for a thread, `itemCount`), so it is PACKED into those shapes for the bridge crossing and
 * UNPACKED on the other side. Nothing about trust changes: the host rebuilds the content from the unpacked fields with
 * `buildNativeActionContent` and signs ITS hash, and the Postmill server verifies the unpacked document (the signature covers `targetId`)
 * against content it recomputed from its own database. A packed document that was altered in transit fails the signature or the hash.
 *
 * Request  (Postmill -> host): `packNativeActionRequest(content)`  ->  a post-shaped object whose `settings` carries `{ _nativeAction: ... }`.
 * Approval (host -> Postmill): `packNativeActionApproval(doc)`     ->  a post-approval-shaped object whose `platforms[0]` carries the extras.
 */
import type { NativeActionContent, NativeActionKind } from './nativeActionContent'

/** The kinds this wire carries today (reply and like). Threads and remote delete add their own fields in their own slices. */
export const WIRE_ACTION_KINDS = ['reply', 'like'] as const
export type WireActionKind = (typeof WIRE_ACTION_KINDS)[number]
export const isWireActionKind = (v: unknown): v is WireActionKind => typeof v === 'string' && (WIRE_ACTION_KINDS as readonly string[]).includes(v)

export const WIRE_REQUEST_MARK = '_nativeAction'
export const WIRE_APPROVAL_PREFIX = 'native-action:'

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)

/** The server's action content (the shape `buildNativeActionContent` takes and `NativeActionContent` has), rebuilt from the packed request. */
export interface NativeActionRaw {
  v: 1
  kind: WireActionKind
  tenantId: string
  provider: string
  organizationId: string
  integrationId: string
  postId: string
  targetId: string
  settings: string
  text?: string
  like?: boolean
}

/** Packs a server-built reply or like content into the shape the bridge accepts for `publish.request`. Null for any other kind. */
export function packNativeActionRequest(content: NativeActionContent | Record<string, unknown>): Record<string, unknown> | null {
  const c = content as Record<string, unknown>
  if (!isObj(c) || !isWireActionKind(c.kind)) return null
  for (const k of ['tenantId', 'organizationId', 'provider', 'integrationId', 'postId', 'targetId']) if (typeof c[k] !== 'string') return null
  if (c.kind === 'reply' && typeof c.text !== 'string') return null
  if (c.kind === 'like' && typeof c.like !== 'boolean') return null
  return {
    v: 1,
    tenantId: c.tenantId,
    organizationId: c.organizationId,
    provider: c.provider,
    integrationId: c.integrationId,
    postId: c.postId,
    content: c.kind === 'reply' ? (c.text as string) : '',
    media: [],
    settings: JSON.stringify({
      [WIRE_REQUEST_MARK]: {
        kind: c.kind,
        targetId: c.targetId,
        ...(c.kind === 'like' ? { like: c.like } : {}),
        settings: typeof c.settings === 'string' ? c.settings : '{}',
      },
    }),
  }
}

/** True when a `publish.request` content object is a packed action (the host then shows the action dialog, never the post dialog). */
export const isNativeActionWire = (content: unknown): boolean => unpackNativeActionRequest(content) !== null

/** Unpacks a packed request into the kind and the raw fields for `buildNativeActionContent`; null when it is not a packed reply or like. */
export function unpackNativeActionRequest(content: unknown): { kind: WireActionKind; tenantId: string; raw: NativeActionRaw } | null {
  if (!isObj(content) || typeof content.settings !== 'string' || content.settings.length > 8000) return null
  let parsed: unknown
  try {
    parsed = JSON.parse(content.settings)
  } catch {
    return null
  }
  if (!isObj(parsed) || Object.keys(parsed).length !== 1 || !isObj(parsed[WIRE_REQUEST_MARK])) return null
  const a = parsed[WIRE_REQUEST_MARK] as Record<string, unknown>
  if (!isWireActionKind(a.kind) || typeof a.targetId !== 'string' || typeof a.settings !== 'string') return null
  for (const k of ['tenantId', 'organizationId', 'provider', 'integrationId', 'postId']) if (typeof content[k] !== 'string') return null
  if (typeof content.content !== 'string') return null
  if (a.kind === 'like' && typeof a.like !== 'boolean') return null
  if (a.kind === 'reply' && a.like !== undefined) return null
  return {
    kind: a.kind,
    tenantId: content.tenantId as string,
    raw: {
      v: 1,
      kind: a.kind,
      tenantId: content.tenantId as string,
      provider: content.provider as string,
      organizationId: content.organizationId as string,
      integrationId: content.integrationId as string,
      postId: content.postId as string,
      targetId: a.targetId,
      settings: a.settings,
      ...(a.kind === 'reply' ? { text: content.content } : { like: a.like as boolean }),
    },
  }
}

const APPROVAL_TEXT = ['postId', 'provider', 'integrationId', 'organizationId', 'contentHash', 'approvedBy', 'approvedAt', 'expiresAt', 'action', 'signature'] as const

/** Packs a signed action approval into the shape the bridge accepts for `publish.approval`. Null when the document is not a complete action approval. */
export function packNativeActionApproval(doc: Record<string, unknown>): Record<string, unknown> | null {
  if (!isObj(doc) || typeof doc.targetId !== 'string' || !doc.targetId) return null
  const out: Record<string, unknown> = {}
  for (const k of APPROVAL_TEXT) {
    if (typeof doc[k] !== 'string' || !(doc[k] as string)) return null
    out[k] = doc[k]
  }
  const extra: Record<string, unknown> = { targetId: doc.targetId }
  if (doc.itemCount !== undefined) {
    if (typeof doc.itemCount !== 'number' || !Number.isInteger(doc.itemCount)) return null
    extra.itemCount = doc.itemCount
  }
  for (const k of Object.keys(doc)) if (!(APPROVAL_TEXT as readonly string[]).includes(k) && k !== 'targetId' && k !== 'itemCount') return null
  out.platforms = [`${WIRE_APPROVAL_PREFIX}${JSON.stringify(extra)}`]
  return out
}

/** Unpacks the approval the host returned into the signed document. Null when it is not a packed action approval. */
export function unpackNativeActionApproval(wire: unknown): Record<string, unknown> | null {
  if (!isObj(wire) || !Array.isArray(wire.platforms) || wire.platforms.length !== 1) return null
  const packed = wire.platforms[0]
  if (typeof packed !== 'string' || !packed.startsWith(WIRE_APPROVAL_PREFIX) || packed.length > 400) return null
  let extra: unknown
  try {
    extra = JSON.parse(packed.slice(WIRE_APPROVAL_PREFIX.length))
  } catch {
    return null
  }
  if (!isObj(extra) || typeof extra.targetId !== 'string' || !extra.targetId) return null
  if (extra.itemCount !== undefined && !(typeof extra.itemCount === 'number' && Number.isInteger(extra.itemCount))) return null
  const out: Record<string, unknown> = {}
  for (const k of APPROVAL_TEXT) {
    if (typeof wire[k] !== 'string' || !(wire[k] as string)) return null
    out[k] = wire[k]
  }
  for (const k of Object.keys(wire)) if (!(APPROVAL_TEXT as readonly string[]).includes(k) && k !== 'platforms') return null
  out.targetId = extra.targetId
  if (extra.itemCount !== undefined) out.itemCount = extra.itemCount
  return out
}

/** Helper for the host dialog: the action kind of a packed request, or null. */
export const wireActionKindOf = (content: unknown): NativeActionKind | null => unpackNativeActionRequest(content)?.kind ?? null
