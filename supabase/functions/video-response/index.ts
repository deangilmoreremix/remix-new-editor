// video-response: the only door for a visitor's recorded reply on a Video Page, and the owner's signed-URL / delete door.
//
// PUBLIC (multipart/form-data, anon key like lead-capture):
//   fields pageId, durationS, consent=true, consentText, [contactId, name, email, message, submissionId, attribution], file (video/webm | video/mp4)
//   -> checks the page is live (landing_page_is_live) and has a Video response component, rate-limits per page and
//      per visitor, enforces size / duration / type caps (and sniffs the real file type), stores the file in the PRIVATE
//      bucket with the service role and inserts the landing_page_video_responses row.
//   -> { ok: true, id } | { ok: false, error }
//
// OWNER (JSON + the owner's Clerk bearer token):
//   { action: 'sign',   id }  -> { ok, url, expiresIn }   short-lived signed URL, only for a row the caller owns (RLS)
//   { action: 'delete', id }  -> { ok }                    removes the FILE first, then the row
//   Ownership is decided by the database: the row is read with the CALLER's token, so another user's id simply
//   is not found. The service role is used only after that, to sign or remove the one file the row names.
//
// The bucket is never public and has no storage policies. Secrets: SUPABASE_URL, SUPABASE_ANON_KEY,
// SUPABASE_SERVICE_ROLE_KEY (all provided by Supabase). Optional VIDEO_RESPONSE_ALLOWED_ORIGINS (comma list, default *).
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";
import {
  BUCKET, LEGACY_BUCKET, LEGACY_REPLY_KEY, LEAD_ID, PAGE_ID, isLegacyReplyPath, ownershipVerdict, MAX_BYTES, SIGNED_URL_SECONDS, LIMITS, RESPONSE_ID, normalizeMime, sniffMime, parseFields, checkCaps,
  findVideoResponseProps, clampPageSeconds, storagePathFor, isSafePath, isPageLive, replyAttribution,
} from "./logic.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
const SUPABASE_ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY") ?? "";
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
const ALLOWED_ORIGINS = (Deno.env.get("VIDEO_RESPONSE_ALLOWED_ORIGINS") ?? "*").split(",").map((s) => s.trim()).filter(Boolean);

function cors(req: Request): Record<string, string> {
  const origin = req.headers.get("origin") ?? "";
  const allow = ALLOWED_ORIGINS.includes("*") ? "*" : (ALLOWED_ORIGINS.includes(origin) ? origin : ALLOWED_ORIGINS[0] ?? "");
  return { "Access-Control-Allow-Origin": allow, "Access-Control-Allow-Methods": "POST, OPTIONS", "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Client-Info, Apikey", Vary: "Origin" };
}
const json = (req: Request, body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors(req), "Content-Type": "application/json", "Cache-Control": "no-store" } });

const clientKey = (req: Request) =>
  req.headers.get("cf-connecting-ip") ?? req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "anonymous";

async function hashKey(value: string, salt: string): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`${salt}:${value}`));
  return Array.from(new Uint8Array(buf).slice(0, 12), (b) => b.toString(16).padStart(2, "0")).join("");
}

const adminClient = () => createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors(req) });
  if (req.method !== "POST") return json(req, { ok: false, error: "Method not allowed" }, 405);
  if (!SUPABASE_URL || !SERVICE_KEY) return json(req, { ok: false, error: "Video replies are not set up on the server." }, 500);

  const type = req.headers.get("content-type") ?? "";
  try {
    if (type.includes("application/json")) return await ownerAction(req);
    if (type.includes("multipart/form-data")) return await upload(req);
    return json(req, { ok: false, error: "Unsupported request" }, 415);
  } catch (_err) {
    return json(req, { ok: false, error: "Something went wrong. Please try again." }, 500);
  }
});

async function upload(req: Request): Promise<Response> {
  // Refuse an oversize body before reading it (the body is the file plus a few small fields).
  const declared = Number(req.headers.get("content-length") ?? "0");
  if (declared > MAX_BYTES + 256 * 1024) return json(req, { ok: false, error: "The video is too large." }, 413);
  const form = await req.formData();
  const parsed = parseFields((k) => form.get(k));
  if (!parsed.ok) return json(req, { ok: false, error: parsed.error }, parsed.status);
  const f = parsed.fields;
  const file = form.get("file");
  if (!(file instanceof File)) return json(req, { ok: false, error: "No video was attached." }, 400);

  const admin = adminClient();
  const { data: page } = await admin.from("landing_pages").select("id, clerk_user_id, config, published, go_live_at, expires_at").eq("id", f.pageId).maybeSingle();
  if (!page) return json(req, { ok: false, error: "Unknown page" }, 404);
  // The database's own rule decides; the local copy of the same rule is only the fallback if the RPC is unavailable.
  const rpc = await admin.rpc("landing_page_is_live", { p_published: page.published, p_go_live_at: page.go_live_at, p_expires_at: page.expires_at });
  const live = typeof rpc.data === "boolean" && !rpc.error ? rpc.data : isPageLive(page);
  if (!live) return json(req, { ok: false, error: "Unknown page" }, 404);
  // Only a page that actually asks for video replies takes them.
  const comp = findVideoResponseProps(page.config);
  if (!comp) return json(req, { ok: false, error: "This page is not collecting video replies." }, 400);
  const pageSeconds = clampPageSeconds(comp.maxSeconds);

  const head = new Uint8Array(await file.slice(0, 16).arrayBuffer());
  const mime = normalizeMime(file.type);
  const denied = checkCaps({ size: file.size, durationS: f.durationS, mime, sniffed: sniffMime(head), pageSeconds });
  if (denied) return json(req, { ok: false, error: denied.error }, denied.status);

  // The same send repeated (a retry) stores nothing new: one row per (page, submissionId).
  if (f.submissionId) {
    const { data: prior } = await admin.from("landing_page_video_responses").select("id").eq("page_id", f.pageId).eq("submission_id", f.submissionId).maybeSingle();
    if (prior) return json(req, { ok: true, id: prior.id, duplicate: true });
  }

  const [perPage, perClient] = await Promise.all([
    admin.rpc("rate_limit_check", { p_scope: "video-response", p_key: f.pageId, p_limit: LIMITS.perPage.limit, p_window_seconds: LIMITS.perPage.windowSeconds }),
    admin.rpc("rate_limit_check", { p_scope: "video-response-client", p_key: await hashKey(clientKey(req), f.pageId), p_limit: LIMITS.perClient.limit, p_window_seconds: LIMITS.perClient.windowSeconds }),
  ]);
  if (perPage.data?.allowed === false || perClient.data?.allowed === false) return json(req, { ok: false, error: "Too many videos sent. Please try again later." }, 429);

  // A personal link only counts when it belongs to this page.
  let contactId: string | null = null;
  if (f.contactId) {
    const { data: c } = await admin.from("landing_page_contacts").select("id").eq("id", f.contactId).eq("page_id", f.pageId).maybeSingle();
    contactId = c?.id ?? null;
  }

  const path = storagePathFor(f.pageId, mime!, crypto.randomUUID());
  const up = await admin.storage.from(BUCKET).upload(path, file, { contentType: mime!, upsert: false });
  if (up.error) return json(req, { ok: false, error: "Could not save the video. Please try again." }, 500);

  const { data: row, error } = await admin.from("landing_page_video_responses").insert({
    page_id: f.pageId, clerk_user_id: page.clerk_user_id, contact_id: contactId, storage_path: path, mime,
    duration_s: Math.min(f.durationS, 125), size_bytes: file.size, consent_at: new Date().toISOString(), consent_text: f.consentText,
    name: f.name, email: f.email, submission_id: f.submissionId, message: f.message,
    // Same attribution the lead form keeps (contactId), set here from the VERIFIED contact only; visitor-sent contact keys are dropped.
    attribution: replyAttribution(f.attribution, contactId),
  }).select("id").single();
  if (error || !row) {
    await admin.storage.from(BUCKET).remove([path]); // never leave a file with no row (and no consent record)
    if (error?.code === "23505" && f.submissionId) { // a parallel retry won the race: report that row
      const { data: prior } = await admin.from("landing_page_video_responses").select("id").eq("page_id", f.pageId).eq("submission_id", f.submissionId).maybeSingle();
      if (prior) return json(req, { ok: true, id: prior.id, duplicate: true });
    }
    return json(req, { ok: false, error: "Could not save the video. Please try again." }, 500);
  }
  // Lead scoring: no event is written here. The Leads tab reads this table and the owner's own rules award points (rule type "video_reply").
  return json(req, { ok: true, id: row.id });
}

async function ownerAction(req: Request): Promise<Response> {
  const auth = req.headers.get("authorization") ?? "";
  if (!auth.startsWith("Bearer ") || auth.slice(7) === SUPABASE_ANON_KEY) return json(req, { ok: false, error: "Sign in to continue." }, 401);
  const body = await req.json().catch(() => ({})) as Record<string, unknown>;
  if (body.action === "sign" && body.leadId !== undefined) return await signLegacy(req, auth, body);
  const id = String(body.id ?? "");
  if (!RESPONSE_ID.test(id)) return json(req, { ok: false, error: "Unknown reply" }, 404);
  // Read the row AS THE CALLER: row level security returns it only to the page owner.
  const asOwner = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, { global: { headers: { Authorization: auth } }, auth: { persistSession: false, autoRefreshToken: false } });
  const { data: row } = await asOwner.from("landing_page_video_responses").select("id, page_id, storage_path").eq("id", id).maybeSingle();
  if (!row || !isSafePath(row.storage_path, row.page_id)) return json(req, { ok: false, error: "Unknown reply" }, 404);
  const admin = adminClient();
  if (body.action === "sign") {
    const { data, error } = await admin.storage.from(BUCKET).createSignedUrl(row.storage_path, SIGNED_URL_SECONDS);
    if (error || !data?.signedUrl) return json(req, { ok: false, error: "Could not open the video." }, 500);
    return json(req, { ok: true, url: data.signedUrl, expiresIn: SIGNED_URL_SECONDS });
  }
  if (body.action === "delete") {
    const rm = await admin.storage.from(BUCKET).remove([row.storage_path]);
    if (rm.error) return json(req, { ok: false, error: "Could not delete the video file, so the reply was kept." }, 500);
    const { error } = await asOwner.from("landing_page_video_responses").delete().eq("id", id);
    if (error) return json(req, { ok: false, error: "The file was deleted but the row could not be removed. Try again." }, 500);
    return json(req, { ok: true });
  }
  return json(req, { ok: false, error: "Unknown action" }, 400);
}

// A reply stored by the older design (lead row whose `VIDEO REPLY` answer is a path in the private bucket `page-responses`).
// The caller must own the page (read with the CALLER's token, so RLS decides); the lead must belong to that page and the path
// must sit in that page's own folder. Only then does the service role sign that one file.
async function signLegacy(req: Request, auth: string, body: Record<string, unknown>): Promise<Response> {
  const pageId = String(body.pageId ?? "");
  const leadId = String(body.leadId ?? "");
  if (!LEAD_ID.test(leadId)) return json(req, { ok: false, error: "Unknown reply" }, 404);
  // Ownership comes from the DATABASE, evaluated on the caller's own token: PostgREST verifies the token's signature and
  // `owns_landing_page` compares the verified `sub` with the page owner. This function runs with verify_jwt = false, so no claim is
  // ever read from the token here, and a forged token fails at PostgREST. Fail closed on any error or non-true answer.
  const asOwner = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, { global: { headers: { Authorization: auth } }, auth: { persistSession: false, autoRefreshToken: false } });
  if (!PAGE_ID.test(pageId) || !ownershipVerdict(await asOwner.rpc("owns_landing_page", { p_page: pageId }))) return json(req, { ok: false, error: "Unknown reply" }, 404);
  const admin = adminClient();
  const page = { id: pageId };
  const { data: lead } = await admin.from("landing_page_leads").select("id, data").eq("id", leadId).eq("page_id", page.id).maybeSingle();
  const path = (lead?.data as Record<string, unknown> | undefined)?.[LEGACY_REPLY_KEY];
  if (!lead || !isLegacyReplyPath(path, page.id)) return json(req, { ok: false, error: "Unknown reply" }, 404);
  const { data, error } = await admin.storage.from(LEGACY_BUCKET).createSignedUrl(path as string, SIGNED_URL_SECONDS);
  if (error || !data?.signedUrl) return json(req, { ok: false, error: "Could not open the video." }, 500);
  return json(req, { ok: true, url: data.signedUrl, expiresIn: SIGNED_URL_SECONDS });
}
