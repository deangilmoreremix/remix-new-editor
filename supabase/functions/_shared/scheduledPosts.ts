// supabase/functions/_shared/scheduledPosts.ts
//
// Pure helpers shared by the social-schedule and social-schedule-worker edge functions (no Deno or network access, so they are
// unit-testable in vitest).
//
// A scheduled POST holds the content and the time; each DESTINATION (platform + connected account) stores exactly what the live
// Social Publish modal would have sent to `${platform}-publish` (see components/modals/SocialPublishModal.jsx buildPayload) so the
// worker can replay it when the post is due. MuAPI's publish endpoints are immediate-only (no publish_at), which is why this exists.

export const SCHEDULE_PLATFORMS = ["youtube", "tiktok", "instagram", "facebook"] as const;
export type SchedulePlatform = (typeof SCHEDULE_PLATFORMS)[number];

/** The only MuAPI endpoints a stored destination can ever call. */
export const PUBLISH_ENDPOINTS: Record<SchedulePlatform, string> = {
  youtube: "youtube-publish",
  tiktok: "tiktok-publish",
  instagram: "instagram-publish",
  facebook: "facebook-publish",
};

export const MIN_LEAD_SECONDS = 60;
export const MAX_LEAD_DAYS = 90;
export const MAX_PENDING_PER_USER = 100;
export const MAX_TARGETS_PER_POST = 8;
export const MAX_ATTEMPTS = 3;
const MAX_URL_LENGTH = 2048;

// Fields the publish endpoint accepts, per platform. Anything else the client sends is dropped, so a scheduled row can never
// carry arbitrary request parameters.
const PAYLOAD_FIELDS: Record<SchedulePlatform, readonly string[]> = {
  youtube: ["title", "description", "tags", "privacy", "category_id", "made_for_kids"],
  tiktok: ["title", "privacy_level", "disable_comment", "disable_duet", "disable_stitch"],
  instagram: ["caption", "media_type", "placement", "share_to_feed", "cover_url", "thumb_offset"],
  facebook: ["caption", "placement"],
};

const VIDEO_ONLY: readonly SchedulePlatform[] = ["youtube", "tiktok"];
const CLIENT_REQUEST_ID = /^[A-Za-z0-9_-]{8,80}$/;
/** Server-chosen path of an uploaded file: <owner id>/<uuid>.<ext> (see register_scheduled_media). */
const MEDIA_PATH = /^[A-Za-z0-9_-]{1,80}\/[0-9a-f-]{36}\.[a-z0-9]{2,5}$/;
export const MEDIA_BUCKET = "scheduled-media";
export const UPLOAD_TYPES = ["video/mp4", "video/quicktime", "video/webm", "image/jpeg", "image/png", "image/webp"] as const;
export const MAX_VIDEO_BYTES = 524_288_000;
export const MAX_THUMBNAIL_BYTES = 2_097_152;

/** True when the path is a well-formed uploaded-file path that belongs to this owner. */
export function isOwnedMediaPath(path: unknown, userId: string): path is string {
  return typeof path === "string" && MEDIA_PATH.test(path) && path.startsWith(`${userId}/`);
}

export interface ValidTarget {
  platform: SchedulePlatform;
  accountId: number;
  payload: Record<string, unknown>;
}

export interface ValidCreateRequest {
  clientRequestId: string;
  /** An https link, or null when the video was uploaded (mediaPath). */
  mediaUrl: string | null;
  mediaPath: string | null;
  thumbnailPath: string | null;
  mediaType: "image" | "video";
  title: string | null;
  description: string | null;
  caption: string;
  hashtags: string[];
  thumbnailUrl: string | null;
  scheduledFor: Date;
  timeZone: string;
  studio: string;
  targets: ValidTarget[];
  /** Present when the request (re)authorizes unattended publishing; null when relying on an already-stored key. */
  muapiKey: string | null;
}

export type ValidationResult =
  | { ok: true; value: ValidCreateRequest }
  | { ok: false; error: string };

export function isHttpsUrl(value: unknown): value is string {
  if (typeof value !== "string" || value.length === 0 || value.length > MAX_URL_LENGTH) return false;
  try {
    return new URL(value).protocol === "https:";
  } catch {
    return false;
  }
}

/** Plain text only: no control characters, trimmed, bounded. */
export function cleanText(value: unknown, max: number): string {
  if (typeof value !== "string") return "";
  // deno-lint-ignore no-control-regex
  return value.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "").trim().slice(0, max);
}

export function isValidTimeZone(tz: unknown): tz is string {
  if (typeof tz !== "string" || tz.length === 0 || tz.length > 64) return false;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

/** Keep only the publish fields allowed for the platform. */
export function pickPublishFields(
  platform: SchedulePlatform,
  payload: unknown,
): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  if (!payload || typeof payload !== "object") return out;
  const source = payload as Record<string, unknown>;
  for (const field of PAYLOAD_FIELDS[platform]) {
    if (source[field] !== undefined && source[field] !== null) out[field] = source[field];
  }
  return out;
}

function validateTarget(t: unknown, mediaType: "image" | "video"): { ok: true; value: ValidTarget } | { ok: false; error: string } {
  if (!t || typeof t !== "object") return { ok: false, error: "Each destination must be an object." };
  const b = t as Record<string, unknown>;
  const platform = b.platform;
  if (typeof platform !== "string" || !(SCHEDULE_PLATFORMS as readonly string[]).includes(platform)) {
    return { ok: false, error: `platform must be one of: ${SCHEDULE_PLATFORMS.join(", ")}.` };
  }
  const p = platform as SchedulePlatform;
  const accountId = Number(b.account_id);
  if (!Number.isSafeInteger(accountId) || accountId <= 0) {
    return { ok: false, error: "account_id must be a positive integer." };
  }
  if (mediaType === "image" && VIDEO_ONLY.includes(p)) {
    return { ok: false, error: `${p === "youtube" ? "YouTube" : "TikTok"} only accepts video.` };
  }
  const payload = pickPublishFields(p, b.payload);
  if ((p === "youtube" || p === "tiktok") && (typeof payload.title !== "string" || payload.title.trim() === "")) {
    return { ok: false, error: `A ${p === "youtube" ? "YouTube" : "TikTok"} post needs a title.` };
  }
  if (JSON.stringify(payload).length > 16 * 1024) return { ok: false, error: "payload is too large." };
  return { ok: true, value: { platform: p, accountId, payload } };
}

/** A new time for an existing destination. Same window as creating a post: at least a minute ahead, at most 90 days. */
export function validateRunAt(value: unknown, now: Date = new Date()): { ok: true; value: Date } | { ok: false; error: string } {
  if (typeof value !== "string") return { ok: false, error: "run_at must be an ISO 8601 timestamp." };
  const when = new Date(value);
  if (Number.isNaN(when.getTime())) return { ok: false, error: "run_at must be an ISO 8601 timestamp." };
  const leadSeconds = (when.getTime() - now.getTime()) / 1000;
  if (leadSeconds < MIN_LEAD_SECONDS) return { ok: false, error: `Pick a time at least ${MIN_LEAD_SECONDS} seconds in the future.` };
  if (leadSeconds > MAX_LEAD_DAYS * 86400) return { ok: false, error: `Pick a time within ${MAX_LEAD_DAYS} days.` };
  return { ok: true, value: when };
}

const EDIT_TEXT_LIMITS: Record<string, number> = {
  title: 200, description: 5000, caption: 5000, privacy: 40, privacy_level: 40, category_id: 10, placement: 40, media_type: 20,
};
const EDIT_BOOLEANS = new Set(["made_for_kids", "disable_comment", "disable_duet", "disable_stitch", "share_to_feed"]);

/**
 * An edit to a destination's publish fields. Only the platform's own fields are kept (the same allow-list as creating); a null
 * removes a field. The result is MERGED into the stored payload by update_scheduled_target. YouTube and TikTok must keep a title.
 */
export function validateEditPatch(
  platform: SchedulePlatform,
  patch: unknown,
): { ok: true; value: Record<string, unknown> } | { ok: false; error: string } {
  if (!patch || typeof patch !== "object" || Array.isArray(patch)) return { ok: false, error: "changes must be an object." };
  const src = patch as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  for (const field of PAYLOAD_FIELDS[platform]) {
    if (!(field in src)) continue;
    const v = src[field];
    if (v === null) {
      if ((field === "title") && (platform === "youtube" || platform === "tiktok")) return { ok: false, error: "A title is required." };
      out[field] = null;
      continue;
    }
    if (field in EDIT_TEXT_LIMITS) {
      if (typeof v !== "string") return { ok: false, error: `${field} must be text.` };
      const text = cleanText(v, EDIT_TEXT_LIMITS[field]);
      if (field === "title" && (platform === "youtube" || platform === "tiktok") && text === "") return { ok: false, error: "A title is required." };
      out[field] = text;
    } else if (field === "tags") {
      if (!Array.isArray(v) || v.length > 30) return { ok: false, error: "At most 30 tags." };
      out.tags = v.map((x) => cleanText(x, 100)).filter(Boolean);
    } else if (EDIT_BOOLEANS.has(field)) {
      if (typeof v !== "boolean") return { ok: false, error: `${field} must be true or false.` };
      out[field] = v;
    } else if (field === "cover_url") {
      if (!isHttpsUrl(v)) return { ok: false, error: "cover_url must be a public https URL." };
      out.cover_url = v;
    } else if (field === "thumb_offset") {
      const n = Number(v);
      if (!Number.isFinite(n) || n < 0 || n > 600_000) return { ok: false, error: "thumb_offset is out of range." };
      out.thumb_offset = n;
    }
  }
  if (Object.keys(out).length === 0) return { ok: false, error: "There is nothing to change." };
  return { ok: true, value: out };
}

export function validateCreateRequest(body: unknown, now: Date = new Date(), userId?: string): ValidationResult {
  if (!body || typeof body !== "object") return { ok: false, error: "Request body must be a JSON object." };
  const b = body as Record<string, unknown>;

  const clientRequestId = b.client_request_id;
  if (typeof clientRequestId !== "string" || !CLIENT_REQUEST_ID.test(clientRequestId)) {
    return { ok: false, error: "client_request_id must be 8 to 80 letters, digits, dashes or underscores." };
  }

  // Something must be published: an uploaded file or a public https link. An empty request is refused here, before anything
  // is stored, uploaded or queued.
  const hasPath = b.media_path !== undefined && b.media_path !== null && b.media_path !== "";
  if (hasPath) {
    if (!userId || !isOwnedMediaPath(b.media_path, userId)) return { ok: false, error: "media_path is not a valid uploaded file." };
  } else if (!isHttpsUrl(b.media_url)) {
    return { ok: false, error: "Choose a video to publish: media_url must be a public https URL, or upload the file." };
  }
  const mediaType = b.media_type === "image" ? "image" : "video";
  const hasThumbPath = b.thumbnail_path !== undefined && b.thumbnail_path !== null && b.thumbnail_path !== "";
  if (hasThumbPath && (!userId || !isOwnedMediaPath(b.thumbnail_path, userId))) {
    return { ok: false, error: "thumbnail_path is not a valid uploaded file." };
  }
  const thumbnailUrl = b.thumbnail_url == null || b.thumbnail_url === "" ? null : b.thumbnail_url;
  if (thumbnailUrl !== null && !isHttpsUrl(thumbnailUrl)) {
    return { ok: false, error: "thumbnail_url must be a public https URL." };
  }

  const timeZone = b.time_zone == null || b.time_zone === "" ? "UTC" : b.time_zone;
  if (!isValidTimeZone(timeZone)) return { ok: false, error: "time_zone must be a valid IANA time zone." };

  // The request carries an absolute instant (ISO 8601 with offset or Z), so daylight saving time cannot shift it.
  if (typeof b.scheduled_for !== "string") return { ok: false, error: "scheduled_for must be an ISO 8601 timestamp." };
  const scheduledFor = new Date(b.scheduled_for);
  if (Number.isNaN(scheduledFor.getTime())) return { ok: false, error: "scheduled_for must be an ISO 8601 timestamp." };
  const leadSeconds = (scheduledFor.getTime() - now.getTime()) / 1000;
  if (leadSeconds < MIN_LEAD_SECONDS) {
    return { ok: false, error: `scheduled_for must be at least ${MIN_LEAD_SECONDS} seconds in the future.` };
  }
  if (leadSeconds > MAX_LEAD_DAYS * 86400) {
    return { ok: false, error: `scheduled_for must be within ${MAX_LEAD_DAYS} days.` };
  }

  if (!Array.isArray(b.targets) || b.targets.length < 1 || b.targets.length > MAX_TARGETS_PER_POST) {
    return { ok: false, error: `targets must list 1 to ${MAX_TARGETS_PER_POST} destinations.` };
  }
  const targets: ValidTarget[] = [];
  const seen = new Set<string>();
  for (const raw of b.targets) {
    const v = validateTarget(raw, mediaType);
    if (!v.ok) return { ok: false, error: v.error };
    const key = `${v.value.platform}:${v.value.accountId}`;
    if (seen.has(key)) return { ok: false, error: "The same account is listed twice." };
    seen.add(key);
    targets.push(v.value);
  }

  const hashtagsRaw = Array.isArray(b.hashtags) ? b.hashtags : [];
  if (hashtagsRaw.length > 30) return { ok: false, error: "At most 30 hashtags." };
  const hashtags = hashtagsRaw.map((h) => cleanText(h, 100)).filter(Boolean);

  // The key is only accepted together with explicit consent for unattended publishing.
  let muapiKey: string | null = null;
  if (b.muapi_api_key !== undefined && b.muapi_api_key !== null && b.muapi_api_key !== "") {
    if (typeof b.muapi_api_key !== "string" || b.muapi_api_key.trim().length === 0 || b.muapi_api_key.length > 256) {
      return { ok: false, error: "muapi_api_key is not valid." };
    }
    if (b.authorize_unattended !== true) {
      return { ok: false, error: "Allow automatic publishing before scheduling: your MuAPI key is stored only so the post can go out while you are away." };
    }
    muapiKey = b.muapi_api_key.trim();
  }

  return {
    ok: true,
    value: {
      clientRequestId,
      mediaUrl: hasPath ? (isHttpsUrl(b.media_url) ? (b.media_url as string) : null) : (b.media_url as string),
      mediaPath: hasPath ? (b.media_path as string) : null,
      thumbnailPath: hasThumbPath ? (b.thumbnail_path as string) : null,
      mediaType,
      title: cleanText(b.title, 200) || null,
      description: cleanText(b.description, 5000) || null,
      caption: cleanText(b.caption, 5000),
      hashtags,
      thumbnailUrl,
      scheduledFor,
      timeZone,
      studio: cleanText(b.studio, 80),
      targets,
      muapiKey,
    },
  };
}

/** The exact JSON body sent to `${platform}-publish`. */
export function buildPublishBody(row: {
  platform: SchedulePlatform;
  account_id: number;
  media_url: string;
  payload: Record<string, unknown>;
  /** The post's thumbnail as a link that is valid RIGHT NOW (signed when the destination became due). */
  thumbnail_url?: string | null;
}): Record<string, unknown> {
  const body: Record<string, unknown> = {
    ...pickPublishFields(row.platform, row.payload),
    account_id: row.account_id,
    media_url: row.media_url,
  };
  // Only Instagram takes a cover image at publish time (YouTube's thumbnail is a follow-up call; Facebook and TikTok take none).
  // A hand-typed cover link in the payload is kept; otherwise the post's own thumbnail is the cover.
  if (row.platform === "instagram" && row.thumbnail_url && !body.cover_url) body.cover_url = row.thumbnail_url;
  return body;
}

export function pollResultState(
  result: { status?: unknown; error?: unknown; message?: unknown } | null,
): "done" | "failed" | "cancelled" | "pending" {
  const status = typeof result?.status === "string" ? result.status.toLowerCase() : "";
  if (status === "completed" || status === "succeeded" || status === "success") return "done";
  if (status === "failed" || status === "error") return "failed";
  if (status === "cancelled" || status === "canceled") return "cancelled";
  return "pending";
}

/**
 * The YouTube publish result only carries the watch URL (https://youtube.com/watch?v=<id>), so the video id is parsed from it.
 * Mirrors extractYoutubeVideoId in src/lib/socialPublishing.js.
 */
export function extractYoutubeVideoId(urlOrId: unknown): string | null {
  if (typeof urlOrId !== "string" || !urlOrId) return null;
  const id = /^[A-Za-z0-9_-]{11}$/;
  if (id.test(urlOrId)) return urlOrId;
  try {
    const u = new URL(urlOrId);
    const v = u.searchParams.get("v");
    if (v && id.test(v)) return v;
    const m = u.pathname.match(/\/(?:shorts|embed|live)\/([A-Za-z0-9_-]{11})/) ||
      (u.hostname === "youtu.be" ? u.pathname.match(/^\/([A-Za-z0-9_-]{11})/) : null);
    return m ? m[1] : null;
  } catch {
    return null;
  }
}

export function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

/** Remove every occurrence of the given secrets (and anything that looks like an API key header value) from a string. */
export function redact(text: unknown, ...secrets: Array<string | null | undefined>): string {
  let out = typeof text === "string" ? text : String(text ?? "");
  for (const s of secrets) if (s && s.length >= 6) out = out.split(s).join("[redacted]");
  return out.replace(/(x-api-key["']?\s*[:=]\s*["']?)[A-Za-z0-9._-]{8,}/gi, "$1[redacted]");
}
