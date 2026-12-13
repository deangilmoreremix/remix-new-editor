import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";
import { requireEntitlement, verifyClerkToken } from "../_shared/clerkAuth.ts";
import {
  MAX_THUMBNAIL_BYTES,
  MAX_VIDEO_BYTES,
  MEDIA_BUCKET,
  redact,
  UPLOAD_TYPES,
  validateCreateRequest,
  validateEditPatch,
  validateRunAt,
  SCHEDULE_PLATFORMS,
  type SchedulePlatform,
} from "../_shared/scheduledPosts.ts";

// social-schedule: the ONLY way a browser creates, cancels or authorizes scheduled posts (Clerk-verified, entitlement-checked,
// service role). Listing is done directly by the client: owners can read their own rows (RLS).
//
// POST { action: "create", client_request_id, media_url, media_type?, title?, description?, caption?, hashtags?, thumbnail_url?,
//        scheduled_for (ISO), time_zone?, studio?, targets: [{ platform, account_id, payload }],
//        muapi_api_key?, authorize_unattended? }
// POST { action: "prepare_upload", kind: "video"|"image"|"thumbnail", content_type, size }
//        -> { path, token, signed_url }   a one-time upload link for a server-chosen path under the caller's own id.
//        The browser uploads the file ONCE; create then references it by `media_path` / `thumbnail_path`.
// POST { action: "cancel", post_id | target_id }
// POST { action: "authorize", muapi_api_key, authorize_unattended: true }   store the key + resume posts that were waiting for it
// POST { action: "revoke_key" }   stop unsent posts (they are flagged, not deleted) and delete the key as soon as nothing needs it
// POST { action: "status" }       { authorized, paused }
// POST { action: "reschedule", target_id, run_at (ISO) }     move a pending destination (drag and drop, edit time); a draft becomes scheduled
// POST { action: "update", target_id, changes: { ...platform publish fields } }   edit a pending destination (null removes a field)
// POST { action: "publish_now", target_id }                  make a pending destination due now (the worker sends it on its next run)
// POST { action: "retry_failed", target_id }                 retry a failure MuAPI definitely answered "no" to (throttled / down / low balance)
// POST { action: "duplicate", target_id, client_request_id } copy a destination into a new DRAFT
// POST { action: "resolve_unknown", target_id, outcome: "published"|"not_published", confirmed: true, post_url? }
// POST { action: "preview_urls", target_ids: [..] }          short-lived links for the owner's stored video / thumbnail previews
//
// The customer's MuAPI key is written to Supabase Vault and is never returned, logged or echoed in an error.

const SUPABASE_URL = Deno.env.get("SUPABASE_URL");
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");

const DEFAULT_ALLOWED_ORIGINS = [
  "https://smartvid.app",
  "https://www.smartvid.app",
  "https://smartvideo2.netlify.app",
  "https://ai-vfx.smartvid.app",
  "https://video-agent.smartvid.app",
];
const DEPLOY_PREVIEW_ORIGIN = /^https:\/\/deploy-preview-\d+--smartvideo2\.netlify\.app$/;
const UUID = /^[0-9a-f-]{36}$/i;

function configuredOrigins(): string[] {
  return (Deno.env.get("ALLOWED_ORIGINS") || "").split(",").map((s) => s.trim()).filter(Boolean);
}

function corsHeaders(req: Request): Record<string, string> {
  const origin = req.headers.get("origin") || "";
  const configured = configuredOrigins();
  const allowed = configured.length > 0
    ? configured.includes(origin)
    : DEFAULT_ALLOWED_ORIGINS.includes(origin) || DEPLOY_PREVIEW_ORIGIN.test(origin);
  return {
    "Access-Control-Allow-Origin": allowed ? origin : (configured[0] || DEFAULT_ALLOWED_ORIGINS[0]),
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Client-Info, Apikey",
    "Vary": "Origin",
  };
}

function json(req: Request, body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { ...corsHeaders(req), "Content-Type": "application/json" } });
}

// Never echo anything that could contain the key.
const POST_COLUMNS = "id, status, scheduled_for, time_zone, media_url, thumbnail_url, title, caption, created_at";
const TARGET_COLUMNS = "id, post_id, platform, account_id, status, run_at, next_attempt_at, attempts, last_error, error_code, post_url, published_at";

const PREVIEW_LINK_SECONDS = 3600;

/** Map the database's business-rule errors to answers the owner can act on. Nothing else about the error is echoed. */
function queueError(req: Request, error: { message?: string; code?: string }, rawKey: string): Response {
  const msg = String(error.message ?? "");
  if (msg.includes("not_found")) return json(req, { error: "That post was not found.", code: "not_found" }, 404);
  if (msg.includes("not_editable")) return json(req, { error: "This post has already started publishing or is finished, so it can no longer be changed.", code: "not_editable" }, 409);
  if (msg.includes("authorization_required")) return json(req, { error: "Allow automatic publishing first.", code: "authorization_required" }, 409);
  if (msg.includes("pending_limit")) return json(req, { error: "You have too many pending scheduled posts. Cancel some or wait for them to publish.", code: "pending_limit" }, 429);
  if (msg.includes("draft_limit")) return json(req, { error: "You have too many drafts. Delete some first.", code: "draft_limit" }, 429);
  if (msg.includes("confirmation_required")) return json(req, { error: "Confirm that you checked the platform.", code: "confirmation_required" }, 400);
  if (error.code === "22023") return json(req, { error: redact(msg, rawKey) }, 400);
  throw error;
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: corsHeaders(req) });
  if (req.method !== "POST") return json(req, { error: "Method not allowed" }, 405);

  if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) {
    console.error("[social-schedule] Missing Supabase environment");
    return json(req, { error: "Server configuration error" }, 500);
  }

  const denial = await requireEntitlement(req, corsHeaders(req));
  if (denial) return denial;
  const identity = await verifyClerkToken(req);
  if (!identity) return json(req, { error: "AUTH_REQUIRED" }, 401);
  const userId = identity.userId;

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return json(req, { error: "Request body must be JSON." }, 400);
  }

  const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);
  const rawKey = typeof body.muapi_api_key === "string" ? body.muapi_api_key : "";

  try {
    switch (body.action) {
      case "create": {
        const parsed = validateCreateRequest(body, new Date(), userId);
        if (!parsed.ok) return json(req, { error: parsed.error }, 400);
        const v = parsed.value;

        // Consent + key first, so a post is never accepted without a way to publish it.
        if (v.muapiKey) {
          const { error: keyError } = await supabase.rpc("save_schedule_key", { p_user: userId, p_key: v.muapiKey });
          if (keyError) throw keyError;
        }

        const { data, error } = await supabase.rpc("create_scheduled_post", {
          p_user: userId,
          p: {
            client_request_id: v.clientRequestId,
            media_url: v.mediaUrl,
            media_path: v.mediaPath,
            thumbnail_path: v.thumbnailPath,
            media_type: v.mediaType,
            title: v.title,
            description: v.description,
            caption: v.caption,
            hashtags: v.hashtags,
            thumbnail_url: v.thumbnailUrl,
            scheduled_for: v.scheduledFor.toISOString(),
            time_zone: v.timeZone,
            studio: v.studio,
            targets: v.targets.map((t) => ({ platform: t.platform, account_id: t.accountId, payload: t.payload })),
          },
        });
        if (error) {
          const msg = String(error.message ?? "");
          if (msg.includes("authorization_required")) {
            return json(req, { error: "Allow automatic publishing before scheduling.", code: "authorization_required" }, 409);
          }
          if (msg.includes("pending_limit")) {
            return json(req, { error: "You have too many pending scheduled posts. Cancel some or wait for them to publish.", code: "pending_limit" }, 429);
          }
          if (msg.includes("media_limit")) {
            return json(req, { error: "Too many uploaded files are waiting. Wait for your scheduled posts to finish, then try again.", code: "media_limit" }, 429);
          }
          if (error.code === "22023") return json(req, { error: redact(msg, rawKey) }, 400);
          throw error;
        }
        const postId = (data as { post_id: string }).post_id;
        const [{ data: post }, { data: targets }] = await Promise.all([
          supabase.from("scheduled_posts").select(POST_COLUMNS).eq("id", postId).single(),
          supabase.from("scheduled_post_targets").select(TARGET_COLUMNS).eq("post_id", postId).order("created_at"),
        ]);
        return json(req, { post, targets: targets ?? [], duplicate: (data as { duplicate: boolean }).duplicate }, (data as { duplicate: boolean }).duplicate ? 200 : 201);
      }

      case "prepare_upload": {
        const kind = body.kind;
        const contentType = typeof body.content_type === "string" ? body.content_type.toLowerCase() : "";
        const size = Number(body.size);
        if (kind !== "video" && kind !== "image" && kind !== "thumbnail") return json(req, { error: "kind must be video, image or thumbnail." }, 400);
        if (!(UPLOAD_TYPES as readonly string[]).includes(contentType)) return json(req, { error: "Upload an MP4, MOV or WebM video, or a JPEG, PNG or WebP image." }, 400);
        if (!Number.isSafeInteger(size) || size < 1 || size > (kind === "thumbnail" ? MAX_THUMBNAIL_BYTES : MAX_VIDEO_BYTES)) {
          return json(req, { error: kind === "thumbnail" ? "Thumbnails must be under 2 MB." : "Files must be under 500 MB." }, 400);
        }
        const { data: path, error } = await supabase.rpc("register_scheduled_media", {
          p_user: userId, p_kind: kind, p_content_type: contentType, p_size: size,
        });
        if (error) {
          if (String(error.message ?? "").includes("media_limit")) {
            return json(req, { error: "Too many uploaded files are waiting. Wait for your scheduled posts to finish, then try again.", code: "media_limit" }, 429);
          }
          if (error.code === "22023") return json(req, { error: "That file cannot be uploaded." }, 400);
          throw error;
        }
        const signed = await supabase.storage.from(MEDIA_BUCKET).createSignedUploadUrl(path as string);
        if (signed.error || !signed.data) throw signed.error ?? new Error("no upload link");
        return json(req, { path, token: signed.data.token, signed_url: signed.data.signedUrl });
      }

      case "cancel": {
        const postId = typeof body.post_id === "string" ? body.post_id : null;
        const targetId = typeof body.target_id === "string" ? body.target_id : null;
        if ((postId && !UUID.test(postId)) || (targetId && !UUID.test(targetId)) || (!postId && !targetId)) {
          return json(req, { error: "post_id or target_id is required." }, 400);
        }
        const { data, error } = await supabase.rpc("cancel_scheduled_targets", { p_user: userId, p_post_id: postId, p_target_id: targetId });
        if (error) throw error;
        if (!data) return json(req, { error: "Only posts that have not started publishing can be cancelled." }, 409);
        return json(req, { cancelled: data });
      }

      case "authorize": {
        if (body.authorize_unattended !== true || !rawKey.trim() || rawKey.length > 256) {
          return json(req, { error: "A MuAPI key and your permission to publish while you are away are both required." }, 400);
        }
        const { error } = await supabase.rpc("save_schedule_key", { p_user: userId, p_key: rawKey.trim() });
        if (error) throw error;
        const { data: resumed, error: resumeError } = await supabase.rpc("resume_after_authorization", { p_user: userId });
        if (resumeError) throw resumeError;
        return json(req, { authorized: true, resumed });
      }

      case "revoke_key": {
        const { data, error } = await supabase.rpc("revoke_schedule_authorization", { p_user: userId });
        if (error) throw error;
        return json(req, { revoked: true, ...(data as Record<string, unknown>) });
      }

      case "status": {
        const [{ data, error }, { data: state }] = await Promise.all([
          supabase.from("social_schedule_keys").select("revoked_at").eq("clerk_user_id", userId).maybeSingle(),
          supabase.rpc("scheduler_state"),
        ]);
        if (error) throw error;
        // `paused` is only a flag: it tells the owner why a post may be waiting. It never exposes who paused it or why.
        return json(req, { authorized: !!data && !data.revoked_at, paused: !!(state as { paused?: boolean } | null)?.paused });
      }

      case "reschedule": {
        const targetId = typeof body.target_id === "string" && UUID.test(body.target_id) ? body.target_id : null;
        if (!targetId) return json(req, { error: "target_id is required." }, 400);
        const when = validateRunAt(body.run_at, new Date());
        if (!when.ok) return json(req, { error: when.error }, 400);
        const { data, error } = await supabase.rpc("reschedule_scheduled_target", { p_user: userId, p_target_id: targetId, p_run_at: when.value.toISOString() });
        if (error) return queueError(req, error, rawKey);
        return json(req, { target: data });
      }

      case "update": {
        const targetId = typeof body.target_id === "string" && UUID.test(body.target_id) ? body.target_id : null;
        if (!targetId) return json(req, { error: "target_id is required." }, 400);
        const { data: row, error: readError } = await supabase.from("scheduled_post_targets")
          .select("platform").eq("id", targetId).eq("clerk_user_id", userId).maybeSingle();
        if (readError) throw readError;
        if (!row || !(SCHEDULE_PLATFORMS as readonly string[]).includes(row.platform)) return json(req, { error: "That post was not found." }, 404);
        const patch = validateEditPatch(row.platform as SchedulePlatform, body.changes);
        if (!patch.ok) return json(req, { error: patch.error }, 400);
        const { data, error } = await supabase.rpc("update_scheduled_target", { p_user: userId, p_target_id: targetId, p_payload: patch.value });
        if (error) return queueError(req, error, rawKey);
        return json(req, { target: data });
      }

      case "publish_now": {
        const targetId = typeof body.target_id === "string" && UUID.test(body.target_id) ? body.target_id : null;
        if (!targetId) return json(req, { error: "target_id is required." }, 400);
        const { data, error } = await supabase.rpc("publish_scheduled_target_now", { p_user: userId, p_target_id: targetId });
        if (error) return queueError(req, error, rawKey);
        return json(req, { target: data });
      }

      case "retry_failed": {
        const targetId = typeof body.target_id === "string" && UUID.test(body.target_id) ? body.target_id : null;
        if (!targetId) return json(req, { error: "target_id is required." }, 400);
        const { data, error } = await supabase.rpc("retry_failed_target", { p_user: userId, p_target_id: targetId });
        if (error) return queueError(req, error, rawKey);
        return json(req, { target: data });
      }

      case "duplicate": {
        const targetId = typeof body.target_id === "string" && UUID.test(body.target_id) ? body.target_id : null;
        const crid = typeof body.client_request_id === "string" && /^[A-Za-z0-9_-]{8,80}$/.test(body.client_request_id) ? body.client_request_id : null;
        if (!targetId || !crid) return json(req, { error: "target_id and client_request_id are required." }, 400);
        const { data, error } = await supabase.rpc("duplicate_scheduled_post", { p_user: userId, p_target_id: targetId, p_client_request_id: crid });
        if (error) return queueError(req, error, rawKey);
        return json(req, data, (data as { duplicate?: boolean })?.duplicate ? 200 : 201);
      }

      case "resolve_unknown": {
        const targetId = typeof body.target_id === "string" && UUID.test(body.target_id) ? body.target_id : null;
        if (!targetId) return json(req, { error: "target_id is required." }, 400);
        if (body.outcome !== "published" && body.outcome !== "not_published") return json(req, { error: "outcome must be published or not_published." }, 400);
        if (body.confirmed !== true) return json(req, { error: "Confirm that you checked the platform." }, 400);
        const postUrl = typeof body.post_url === "string" ? body.post_url.slice(0, 2048) : null;
        const { data, error } = await supabase.rpc("resolve_unknown_target", {
          p_user: userId, p_target_id: targetId, p_outcome: body.outcome, p_confirmed: true, p_post_url: postUrl,
        });
        if (error) return queueError(req, error, rawKey);
        return json(req, { target: data });
      }

      case "preview_urls": {
        const ids = Array.isArray(body.target_ids) ? body.target_ids.filter((x): x is string => typeof x === "string" && UUID.test(x)).slice(0, 100) : [];
        if (ids.length === 0) return json(req, { previews: {} });
        const { data: rows, error } = await supabase.rpc("scheduled_preview_paths", { p_user: userId, p_target_ids: ids });
        if (error) throw error;
        const paths = new Set<string>();
        for (const r of (rows ?? []) as Array<{ media_path: string | null; thumbnail_path: string | null }>) {
          if (r.media_path) paths.add(r.media_path);
          if (r.thumbnail_path) paths.add(r.thumbnail_path);
        }
        const urls: Record<string, string> = {};
        if (paths.size > 0) {
          const { data: signed, error: signError } = await supabase.storage.from(MEDIA_BUCKET).createSignedUrls([...paths], PREVIEW_LINK_SECONDS);
          if (signError) throw signError;
          for (const item of signed ?? []) if (item.path && item.signedUrl) urls[item.path] = item.signedUrl;
        }
        const previews: Record<string, { media_url: string | null; thumbnail_url: string | null }> = {};
        for (const r of (rows ?? []) as Array<{ target_id: string; media_path: string | null; thumbnail_path: string | null }>) {
          previews[r.target_id] = {
            media_url: r.media_path ? urls[r.media_path] ?? null : null,
            thumbnail_url: r.thumbnail_path ? urls[r.thumbnail_path] ?? null : null,
          };
        }
        return json(req, { previews });
      }

      default:
        return json(req, { error: "Unknown action." }, 400);
    }
  } catch (err) {
    console.error("[social-schedule] failed:", redact((err as Error)?.message ?? err, rawKey));
    return json(req, { error: "Could not complete the request." }, 500);
  }
});
