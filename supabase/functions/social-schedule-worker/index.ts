import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";
import { constantTimeEqual } from "../_shared/scheduledPosts.ts";
import {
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
    loadPost: async (postId) => {
      const r = await client.from("scheduled_posts").select("media_url, thumbnail_url, title").eq("id", postId).maybeSingle();
      return r.error ? null : (r.data as PostInfo | null);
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
    sweepKeys: async () => {
      const r = await client.from("social_schedule_keys").select("clerk_user_id").not("revoked_at", "is", null);
      let n = 0;
      for (const row of r.data ?? []) {
        const d = await client.rpc("delete_schedule_key_if_idle", { p_user: row.clerk_user_id });
        if (d.data === true) n++;
      }
      return n;
    },
  };
}

Deno.serve(async (req: Request) => {
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);
  if (!supabase || !CRON_SECRET) {
    console.error("[social-schedule-worker] Missing configuration");
    return json({ error: "Server configuration error" }, 500);
  }
  const provided = req.headers.get("x-cron-secret") || "";
  if (!constantTimeEqual(provided, CRON_SECRET)) return json({ error: "Unauthorized" }, 401);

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
    return json({ ok: true, ...summary });
  } catch (err) {
    // The message can mention the database or MuAPI, never a customer key (keys are redacted inside the core).
    console.error("[social-schedule-worker] run failed:", (err as Error)?.message ?? err);
    return json({ ok: false, error: "run_failed" }, 500);
  }
});
