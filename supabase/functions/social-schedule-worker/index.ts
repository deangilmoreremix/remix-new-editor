import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";
import { constantTimeEqual, MEDIA_BUCKET, redact } from "../_shared/scheduledPosts.ts";
import {
  runRecord,
  runWorkerPass,
  type MuapiCall,
  type OwnerNotification,
  type PostInfo,
  type TargetPatch,
  type TargetRow,
  type WorkerDb,
} from "../_shared/scheduleWorkerCore.ts";

// social-schedule-worker: the ONE shared scheduled-publishing worker. Woken every minute by pg_cron (public.run_social_schedule_worker)
// only when there is work and the scheduler is not paused. Authenticated by the shared x-cron-secret header, never by a user token.
//
// Each run: recover abandoned destinations (never re-sending), claim due destinations atomically, publish them to MuAPI with each
// owner's own key, follow accepted posts to their real outcome, notify, and delete keys nobody needs any more.
// All decisions live in ../_shared/scheduleWorkerCore.ts (unit-tested); this file only connects the real database and MuAPI.

const SUPABASE_URL = Deno.env.get("SUPABASE_URL");
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
const CRON_SECRET = Deno.env.get("SOCIAL_SCHEDULE_CRON_SECRET");
const MUAPI_BASE_URL = (Deno.env.get("MUAPI_BASE_URL") || "https://api.muapi.ai").replace(/\/+$/, "");
const BUDGET_MS = 45_000; // well inside the edge runtime limit
const REQUEST_TIMEOUT_MS = 15_000;
// A link signed for one destination only has to outlive the moment MuAPI fetches it; two hours covers a slow fetch and retries.
const SIGNED_LINK_SECONDS = 2 * 60 * 60;

const supabase = SUPABASE_URL && SUPABASE_SERVICE_ROLE_KEY ? createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY) : null;

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

function muapiFor(key: string): MuapiCall {
  return async (path, init) => {
    const res = await fetch(`${MUAPI_BASE_URL}/api/v1/${path}`, {
      method: init?.method ?? "GET",
      headers: { "x-api-key": key, ...(init?.body ? { "Content-Type": "application/json" } : {}) },
      body: init?.body ? JSON.stringify(init.body) : undefined,
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    let data: Record<string, unknown> | null = null;
    try { data = await res.json(); } catch { /* non-JSON body */ }
    const ra = Number(res.headers.get("retry-after"));
    return { status: res.status, ok: res.ok, data, retryAfterSeconds: Number.isFinite(ra) && ra > 0 ? ra : undefined };
  };
}

function makeDb(client: NonNullable<typeof supabase>): WorkerDb {
  const must = <T>(r: { data: T | null; error: { message: string } | null }): T => {
    if (r.error) throw new Error(r.error.message);
    return r.data as T;
  };
  return {
    // Fail CLOSED: if the switch cannot be read, nothing is published.
    state: async () => {
      const r = await client.rpc("scheduler_state");
      return { paused: r.error ? true : !!(r.data as { paused?: boolean } | null)?.paused };
    },
    recoverStuck: async () => must(await client.rpc("recover_stuck_scheduler_targets")) as { outcome_unknown: number; released: number },
    claim: async (limit, leaseSeconds, worker) =>
      (must(await client.rpc("claim_due_scheduler_targets", { p_limit: limit, p_lease_seconds: leaseSeconds, p_worker: worker })) ?? []) as TargetRow[],
    // Uploaded files are signed NOW, when the destination is due, so a link can never have expired by the time MuAPI fetches it.
    // A file that is gone gives an empty media link (the destination fails with a clear message and nothing is sent) or no
    // thumbnail (the post still goes out).
    loadPost: async (postId) => {
      const r = await client.from("scheduled_posts")
        .select("media_url, media_path, thumbnail_url, thumbnail_path, title").eq("id", postId).maybeSingle();
      if (r.error || !r.data) return null;
      const row = r.data as { media_url: string | null; media_path: string | null; thumbnail_url: string | null; thumbnail_path: string | null; title: string | null };
      const sign = async (path: string | null): Promise<string | null> => {
        if (!path) return null;
        const s = await client.storage.from(MEDIA_BUCKET).createSignedUrl(path, SIGNED_LINK_SECONDS);
        return s.error || !s.data?.signedUrl ? null : s.data.signedUrl;
      };
      const media = row.media_path ? await sign(row.media_path) : row.media_url;
      const thumb = row.thumbnail_path ? await sign(row.thumbnail_path) : row.thumbnail_url;
      return { media_url: media ?? "", thumbnail_url: thumb, title: row.title } as PostInfo;
    },
    readKey: async (userId) => {
      const r = await client.rpc("read_schedule_key", { p_user: userId });
      return r.error ? null : ((r.data as string | null) ?? null);
    },
    // A write is accepted only from the run that holds the lease (locked_by) and never over a cancellation.
    update: async (targetId, worker, patch: TargetPatch) => {
      const r = await client.from("scheduled_post_targets")
        .update({ ...patch, updated_at: new Date().toISOString() })
        .eq("id", targetId).eq("locked_by", worker).neq("status", "cancelled")
        .select("id");
      if (r.error) throw new Error(r.error.message);
      return (r.data?.length ?? 0) === 1;
    },
    release: async (targetId, nextIso) => {
      await client.rpc("release_scheduler_target", { p_id: targetId, p_next: nextIso ?? null });
    },
    refreshPost: async (postId) => {
      await client.rpc("refresh_scheduled_post_status", { p_post_id: postId });
    },
    notify: async (n: OwnerNotification) => {
      await client.from("owner_notifications").upsert(n, { onConflict: "clerk_user_id,dedupe_key", ignoreDuplicates: true });
    },
    // Delete files no destination can publish any more. A failed removal leaves the row released, so it is offered again later.
    sweepMedia: async (limit) => {
      const r = await client.rpc("claim_scheduled_media_to_sweep", { p_limit: limit });
      const rows = (r.data ?? []) as Array<{ id: string; path: string }>;
      if (r.error || rows.length === 0) return 0;
      const removed = await client.storage.from(MEDIA_BUCKET).remove(rows.map((x) => x.path));
      if (removed.error) return 0;
      const f = await client.rpc("forget_scheduled_media", { p_ids: rows.map((x) => x.id) });
      return f.error ? 0 : rows.length;
    },
    sweepKeys: async () => {
      // Revoked keys, plus keys whose owner has nothing left pending (idle past a short grace period).
      const revoked = await client.from("social_schedule_keys").select("clerk_user_id").not("revoked_at", "is", null).limit(50);
      const idle = await client.rpc("idle_schedule_key_owners", { p_limit: 50 });
      const owners = new Set<string>();
      for (const row of revoked.data ?? []) owners.add(row.clerk_user_id);
      for (const row of (idle.data ?? []) as { clerk_user_id: string }[]) owners.add(row.clerk_user_id);
      let n = 0;
      for (const owner of owners) {
        const d = await client.rpc("delete_schedule_key_if_idle", { p_user: owner });
        if (d.data === true) n++;
      }
      return n;
    },
  };
}

const RECORD_TIMEOUT_MS = 5_000;

Deno.serve(async (req: Request) => {
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);
  if (!supabase || !CRON_SECRET) {
    console.error("[social-schedule-worker] Missing configuration");
    return json({ error: "Server configuration error" }, 500);
  }
  const provided = req.headers.get("x-cron-secret") || "";
  if (!constantTimeEqual(provided, CRON_SECRET)) return json({ error: "Unauthorized" }, 401);

  const startedMs = Date.now();
  // Best effort: the run record feeds the admin page and must never fail or slow a run.
  const record = async (result: Parameters<typeof runRecord>[2]) => {
    try {
      // supabase-js resolves with { error } instead of throwing, so read it; and never let this call hold the response open.
      const { error } = await supabase.rpc("record_scheduler_run", { p: runRecord(startedMs, Date.now(), result) })
        .abortSignal(AbortSignal.timeout(RECORD_TIMEOUT_MS));
      if (error) console.error("[social-schedule-worker] could not record the run:", redact(String(error.message ?? error).slice(0, 200)));
    } catch (e) {
      console.error("[social-schedule-worker] could not record the run:", (e as Error)?.message ?? e);
    }
  };

  try {
    const summary = await runWorkerPass(makeDb(supabase), {
      workerId: `w-${crypto.randomUUID()}`,
      budgetMs: BUDGET_MS,
      now: () => Date.now(),
      sleep: (ms) => new Promise((r) => setTimeout(r, ms)),
      random: () => Math.random(),
      muapiFor,
      spacingMs: 250,
    });
    console.log("[social-schedule-worker]", JSON.stringify(summary));
    await record({ summary });
    return json({ ok: true, ...summary });
  } catch (err) {
    // The detail stays in the function log, redacted and cut; the stored run record only ever gets the fixed code "run_failed".
    console.error("[social-schedule-worker] run failed:", redact(String((err as Error)?.message ?? err).slice(0, 300)));
    await record({ error: err });
    return json({ ok: false, error: "run_failed" }, 500);
  }
});
