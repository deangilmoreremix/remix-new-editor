// Pure rules for the video-response edge function (no Deno, no network): caps, sniffing, page lookup, paths.
// Tested from src/test/video-response-logic.test.js. The browser copy of the caps is src/lib/landingPages/videoResponse.js
// and a test keeps the two equal.

export const BUCKET = "page-video-responses";
export const MAX_BYTES = 50 * 1024 * 1024; // 50 MiB, the same as the bucket's file size limit
export const MAX_SECONDS = 120; // hard ceiling whatever the page asks for
export const MIN_SECONDS = 1;
export const SLACK_SECONDS = 3; // a recorder's reported length can run a little over the stop point
export const DEFAULT_PAGE_SECONDS = 60;
export const ALLOWED_MIME = ["video/webm", "video/mp4"] as const;
export const COMPONENT_TYPE = "VideoResponse";
export const SIGNED_URL_SECONDS = 120;
export const PAGE_ID = /^[A-Za-z0-9_-]{8,32}$/;
export const CONTACT_ID = /^[A-Za-z0-9_-]{6,40}$/;
export const RESPONSE_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
export const STATUSES = ["new", "seen", "archived"] as const;
// Owner's decision on a reply (shared with OpenHiggsBolt's review). "pending" is stored as NULL.
export const REVIEWS = ["approved", "rejected", "pending"] as const;
// Fields both apps send (additive): an idempotency key per send, a short message, the campaign / prospect attribution.
export const SUBMISSION_ID = /^[A-Za-z0-9_-]{6,80}$/;
export const MESSAGE_MAX = 400;
export const ATTRIBUTION_MAX = 600;
// Replies stored by the older OpenHiggsBolt design: private bucket `page-responses`, path <pageId>/<uuid>.<ext>, saved as the
// `VIDEO REPLY` answer of a landing_page_leads row. Still readable (signed for the owner) but nothing new is written there.
export const LEGACY_BUCKET = "page-responses";
export const LEGACY_REPLY_KEY = "VIDEO REPLY";
export const LEAD_ID = /^[1-9][0-9]{0,17}$/;
// Per page and per visitor (hashed IP + page). Counts are for the rate_limit_check RPC the other public functions use.
export const LIMITS = {
  perPage: { limit: 40, windowSeconds: 3600 },
  perClient: { limit: 4, windowSeconds: 900 },
} as const;

type Json = Record<string, unknown>;

/** "video/webm;codecs=vp8,opus" -> "video/webm"; anything that is not on the allow-list -> null. */
export function normalizeMime(raw: unknown): "video/webm" | "video/mp4" | null {
  const base = String(raw ?? "").split(";")[0].trim().toLowerCase();
  return (ALLOWED_MIME as readonly string[]).includes(base) ? (base as "video/webm" | "video/mp4") : null;
}

/** MP4 major brands a video can carry (the same list OpenHiggsBolt used). */
export const MP4_VIDEO_BRANDS = new Set(["isom", "iso2", "iso3", "iso4", "iso5", "iso6", "mp41", "mp42", "avc1", "dash", "M4V "]);

/** The first bytes of the file must really be WebM (EBML header) or MP4 (an ftyp box), whatever the client said. */
export function sniffMime(head: Uint8Array): "video/webm" | "video/mp4" | null {
  if (head.length >= 4 && head[0] === 0x1a && head[1] === 0x45 && head[2] === 0xdf && head[3] === 0xa3) return "video/webm";
  if (head.length >= 12 && head[4] === 0x66 && head[5] === 0x74 && head[6] === 0x79 && head[7] === 0x70) {
    const brand = String.fromCharCode(head[8], head[9], head[10], head[11]);
    return MP4_VIDEO_BRANDS.has(brand) ? "video/mp4" : null; // heic / M4A audio / QuickTime brands are not a video reply
  }
  return null;
}

/** Seconds the page owner allows (30 to 120), from the page's Video response component. Default 60 when unset or odd. */
export function clampPageSeconds(v: unknown): number {
  const n = Math.round(Number(v));
  if (!Number.isFinite(n)) return DEFAULT_PAGE_SECONDS;
  return Math.max(30, Math.min(MAX_SECONDS, n));
}

/** Find the page's Video response component anywhere in its Puck data (content, zones, nested slots). Bounded walk. */
export function findVideoResponseProps(config: unknown): Json | null {
  let budget = 5000;
  const walk = (node: unknown, depth: number): Json | null => {
    if (!node || typeof node !== "object" || depth > 12 || budget-- <= 0) return null;
    if (Array.isArray(node)) {
      for (const n of node) { const hit = walk(n, depth + 1); if (hit) return hit; }
      return null;
    }
    const o = node as Json;
    if (o.type === COMPONENT_TYPE && o.props && typeof o.props === "object") return o.props as Json;
    for (const k of Object.keys(o)) { const hit = walk(o[k], depth + 1); if (hit) return hit; }
    return null;
  };
  return walk(config, 0);
}

export type Fields = {
  pageId: string; contactId: string | null; durationS: number; consent: boolean; consentText: string; name: string | null; email: string | null;
  submissionId: string | null; message: string | null; attribution: Record<string, string | number> | null;
};

/** The attribution reduced to whole string / number fields that fit `max` characters as JSON. A field is dropped, never cut. */
export function capAttribution(raw: unknown, max = ATTRIBUTION_MAX): Record<string, string | number> | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const kept: Record<string, string | number> = {};
  let size = 2;
  for (const [k, v] of Object.entries(raw as Json)) {
    if (typeof v !== "string" && typeof v !== "number") continue;
    if (!/^[A-Za-z0-9_.-]{1,40}$/.test(k)) continue;
    const cost = `${JSON.stringify(k)}:${JSON.stringify(v)},`.length;
    if (size + cost > max) continue;
    kept[k] = v; size += cost;
  }
  return Object.keys(kept).length ? kept : null;
}

/** Attribution arrives as a JSON string in a form field (or an object from a server caller). Bad JSON is ignored. */
export function parseAttribution(raw: unknown): Record<string, string | number> | null {
  if (typeof raw === "string") {
    if (!raw || raw.length > ATTRIBUTION_MAX * 3) return null;
    try { return capAttribution(JSON.parse(raw)); } catch { return null; }
  }
  return capAttribution(raw);
}

// Keys only the server may set on a reply's attribution. A visitor-supplied value under any of these is dropped, so a reply can
// never be attributed to a contact (or lead) the server did not verify.
export const RESERVED_ATTRIBUTION_KEYS = ["contactid", "contact_id", "leadid", "lead_id"] as const;

/** The attribution stored with a reply: the visitor's campaign fields (UTM etc., capped) plus `contactId` set by the SERVER only.
 *  `verifiedContactId` must already have been checked against landing_page_contacts for this page (null when `c` was absent or is
 *  not one of the page owner's contacts). Any client-sent contactId / leadId key is removed first. `contactId` is the same key the
 *  lead form stores in video_leads.source.contactId. Null when nothing is left. */
export function replyAttribution(clientAttribution: Record<string, string | number> | null, verifiedContactId: string | null): Record<string, string | number> | null {
  const rest: Record<string, string | number> = {};
  for (const [k, v] of Object.entries(clientAttribution ?? {})) {
    if (!(RESERVED_ATTRIBUTION_KEYS as readonly string[]).includes(k.toLowerCase())) rest[k] = v;
  }
  if (!verifiedContactId || !CONTACT_ID.test(verifiedContactId)) return Object.keys(rest).length ? rest : null;
  const own = { contactId: verifiedContactId };
  const room = ATTRIBUTION_MAX - `${JSON.stringify("contactId")}:${JSON.stringify(verifiedContactId)},`.length;
  return { ...own, ...(capAttribution(rest, room) ?? {}) };
}

/** The path of a reply stored by the older design: <pageId>/<uuid>.webm|mp4, inside this page's own folder only. */
export function isLegacyReplyPath(path: unknown, pageId: string): boolean {
  return typeof path === "string" && PAGE_ID.test(pageId) && path.startsWith(`${pageId}/`)
    && /^[A-Za-z0-9_-]{8,32}\/[a-f0-9-]{36}\.(webm|mp4)$/.test(path);
}

const clip = (v: unknown, n: number) => String(v ?? "").replace(/\p{Cc}/gu, " ").trim().slice(0, n);
const EMAIL = /^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,}$/;

/** Validate the text fields of the upload form. Returns { ok:false, error } with a plain message, or the cleaned fields. */
export function parseFields(get: (k: string) => unknown): { ok: true; fields: Fields } | { ok: false; error: string; status: number } {
  const pageId = String(get("pageId") ?? "");
  if (!PAGE_ID.test(pageId)) return { ok: false, error: "Unknown page", status: 404 };
  const consent = String(get("consent") ?? "") === "true";
  if (!consent) return { ok: false, error: "Please tick the consent box before sending.", status: 400 };
  const consentText = clip(get("consentText"), 500);
  if (!consentText) return { ok: false, error: "Consent wording is missing.", status: 400 };
  const durationS = Number(get("durationS"));
  if (!Number.isFinite(durationS) || durationS < MIN_SECONDS) return { ok: false, error: "The video is too short.", status: 400 };
  const c = String(get("contactId") ?? "");
  const emailRaw = clip(get("email"), 254);
  if (emailRaw && !EMAIL.test(emailRaw)) return { ok: false, error: "That email address does not look right.", status: 400 };
  return {
    ok: true,
    fields: {
      pageId, contactId: CONTACT_ID.test(c) ? c : null, durationS: Math.round(durationS * 10) / 10, consent, consentText, name: clip(get("name"), 120) || null, email: emailRaw || null,
      submissionId: SUBMISSION_ID.test(String(get("submissionId") ?? "")) ? String(get("submissionId")) : null,
      message: clip(get("message"), MESSAGE_MAX) || null,
      attribution: parseAttribution(get("attribution")),
    },
  };
}

/** Size / duration / type caps against what the page asked for. null = fine, otherwise the visitor-facing reason. */
export function checkCaps(opts: { size: number; durationS: number; mime: string | null; sniffed: string | null; pageSeconds: number }): { error: string; status: number } | null {
  if (!opts.mime) return { error: "Only WebM or MP4 video can be sent.", status: 415 };
  if (!opts.sniffed || opts.sniffed !== opts.mime) return { error: "That file is not a valid video of the type it says.", status: 415 };
  if (!(opts.size > 0)) return { error: "The video is empty.", status: 400 };
  if (opts.size > MAX_BYTES) return { error: `The video is over the ${Math.round(MAX_BYTES / 1048576)} MB limit.`, status: 413 };
  const max = Math.min(MAX_SECONDS, opts.pageSeconds) + SLACK_SECONDS;
  if (opts.durationS > max) return { error: `The video is longer than the ${opts.pageSeconds} seconds this page allows.`, status: 413 };
  return null;
}

/** Storage key: <pageId>/<random>.<ext>. Never built from anything the visitor typed. */
export function storagePathFor(pageId: string, mime: "video/webm" | "video/mp4", rand: string): string {
  return `${pageId}/${rand.replace(/[^a-z0-9]/gi, "").slice(0, 32)}.${mime === "video/mp4" ? "mp4" : "webm"}`;
}

/** Outside the page's own folder, or with odd characters, a stored path is refused (guards delete / sign). */
export function isSafePath(path: string, pageId: string): boolean {
  return PAGE_ID.test(pageId) && path.startsWith(`${pageId}/`) && /^[A-Za-z0-9_-]{8,32}\/[a-z0-9]{8,32}\.(webm|mp4)$/.test(path);
}

/** Same window rule as landing_page_is_live(published, go_live_at, expires_at), for the service-role code path. */
export function isPageLive(row: { published?: unknown; go_live_at?: unknown; expires_at?: unknown } | null | undefined, now = Date.now()): boolean {
  if (!row || row.published !== true) return false;
  if (row.go_live_at && new Date(String(row.go_live_at)).getTime() > now) return false;
  if (row.expires_at && new Date(String(row.expires_at)).getTime() <= now) return false;
  return true;
}

/** Verdict of the database's own ownership check (`owns_landing_page`, run with the CALLER's token so PostgREST verifies the signature
 *  and the SQL compares the verified `sub`). Only an explicit `true` without an error counts; everything else fails closed. */
export function ownershipVerdict(result: { data?: unknown; error?: unknown } | null | undefined): boolean {
  return !!result && !result.error && result.data === true;
}
