// supabase/functions/_shared/scheduleWorkerCore.ts
//
// The scheduling worker's logic with NO Deno, network or database access: everything it touches is injected, so the duplicate-
// prevention rules, retry policy, lease handling and time budget are unit-tested (src/test/schedule-worker-core.test.js).
//
// Rules this module enforces (a missed publication is recoverable by the owner; a duplicate public post is not):
//   1. A destination is marked "submit started" in the database BEFORE MuAPI is called. If a run dies afterwards, the database
//      recovery turns it into outcome_unknown. It is never sent again automatically.
//   2. A network failure, a timeout, a 5xx other than 503, or an unreadable reply leaves the outcome UNKNOWN: never retried.
//   3. Only 429 and 503 (MuAPI certainly did not take the post) are retried, with bounded exponential backoff + jitter, honouring
//      Retry-After, and never more than max_attempts times.
//   4. Once MuAPI returns a request id the post is only FOLLOWED (polled), never sent again. A failed lookup is not a rejection.
//   5. 401 / 402 / 403 / 404 / 409 are never retried: they need the owner (key, balance, account), so the destination says so.
//   6. A late write from a run that lost its lease is refused (persist returns false) and the run stops touching that row.

import {
  buildPublishBody,
  extractYoutubeVideoId,
  isHttpsUrl,
  PUBLISH_ENDPOINTS,
  pollResultState,
  redact,
  type SchedulePlatform,
} from "./scheduledPosts.ts";

export type TargetStatus =
  | "scheduled" | "processing" | "submitted" | "published" | "retry_scheduled"
  | "failed" | "cancelled" | "authorization_required" | "outcome_unknown";

export interface TargetRow {
  id: string;
  post_id: string;
  clerk_user_id: string;
  platform: SchedulePlatform;
  account_id: number;
  payload: Record<string, unknown>;
  status: TargetStatus;
  attempts: number;
  max_attempts: number;
  request_id: string | null;
  submit_started_at: string | null;
  submitted_at: string | null;
  result: Record<string, unknown> | null;
}

export interface PostInfo {
  media_url: string;
  thumbnail_url: string | null;
  title?: string | null;
}

export interface TargetPatch {
  status?: TargetStatus;
  error_code?: string | null;
  last_error?: string | null;
  request_id?: string | null;
  post_url?: string | null;
  result?: Record<string, unknown> | null;
  next_attempt_at?: string;
  published_at?: string | null;
  submit_started_at?: string | null;
  submitted_at?: string | null;
  locked_until?: string | null;
}

export interface MuapiResponse {
  status: number;
  ok: boolean;
  data: Record<string, unknown> | null;
  retryAfterSeconds?: number;
}

export type MuapiCall = (path: string, init?: { method?: "GET" | "POST"; body?: unknown }) => Promise<MuapiResponse>;

export interface CoreDeps {
  muapi: MuapiCall;
  /** Writes a patch guarded by this run's lease. Resolves false when the lease was lost (another run owns the row). */
  persist: (patch: TargetPatch) => Promise<boolean>;
  now: () => number;
  sleep: (ms: number) => Promise<void>;
  random: () => number;
  /** Epoch ms after which no new work may start. */
  deadline: number;
  /** Secrets to strip from any text stored or logged. */
  secrets?: string[];
}

export type OutcomeKind =
  | "published" | "failed" | "authorization_required" | "outcome_unknown"
  | "retry_scheduled" | "submitted" | "lease_lost";

export interface TargetOutcome {
  kind: OutcomeKind;
  /** True when this is the destination's last state (a notification is due). */
  final: boolean;
  code?: string;
  message?: string;
  url?: string | null;
  /** MuAPI asked for a pause (429/503): the run should not start more submissions before this many seconds. */
  throttleSeconds?: number;
}

const iso = (ms: number) => new Date(ms).toISOString();
const clip = (s: unknown, n = 300) => String(s ?? "").slice(0, n);
const POLL_GIVE_UP_MS = 2 * 60 * 60 * 1000;

// ---------------------------------------------------------------- failure classification
export type FailureClass =
  | { kind: "retry"; code: string; message: string }
  | { kind: "authorization_required"; code: string; message: string }
  | { kind: "failed"; code: string; message: string }
  | { kind: "unknown"; code: string; message: string };

/** Plain-language reasons the owner sees. No secrets, no raw provider bodies. */
export function describeHttp(status: number): string {
  if (status === 401) return "MuAPI rejected your API key. Authorize scheduling again with a valid key.";
  if (status === 402) return "Your MuAPI balance is too low to publish. Add credit, then schedule the post again.";
  if (status === 403) return "MuAPI did not allow this publish (check your MuAPI access and balance).";
  if (status === 404 || status === 409) return "This social account is not connected any more. Reconnect it in MuAPI, then schedule the post again.";
  if (status === 429) return "MuAPI is rate limiting requests.";
  if (status === 503) return "MuAPI is temporarily unavailable.";
  return `MuAPI returned status ${status}.`;
}

/** What to do with a publish SUBMIT that came back without a request id. */
export function classifyPublishFailure(status: number, attempts: number, maxAttempts: number): FailureClass {
  switch (status) {
    case 401: return { kind: "authorization_required", code: "invalid_key", message: describeHttp(401) };
    case 402: return { kind: "failed", code: "insufficient_credits", message: describeHttp(402) };
    case 403: return { kind: "failed", code: "forbidden", message: describeHttp(403) };
    case 404:
    case 409: return { kind: "authorization_required", code: "account_disconnected", message: describeHttp(status) };
    case 429:
    case 503: {
      const code = status === 429 ? "rate_limited" : "provider_unavailable";
      return attempts < maxAttempts
        ? { kind: "retry", code, message: describeHttp(status) }
        : { kind: "failed", code, message: `${describeHttp(status)} It still failed after ${maxAttempts} attempts.` };
    }
    default:
      if (status >= 500) {
        return { kind: "unknown", code: "outcome_unknown", message: `MuAPI answered ${status} and it is unknown whether the post went out. Check the platform before posting it again.` };
      }
      return { kind: "failed", code: "rejected", message: `${describeHttp(status)} The request was rejected, so it was not retried.` };
  }
}

/** Seconds before the next automatic attempt: 2, 4, 8 minutes (cap 30), +/-20% jitter, never earlier than Retry-After (cap 1 hour). */
export function retryDelaySeconds(attempt: number, retryAfterSeconds: number | undefined, random: () => number): number {
  const base = Math.min(1800, 120 * 2 ** Math.max(0, attempt - 1));
  const jittered = Math.round(base * (0.8 + random() * 0.4));
  const wanted = retryAfterSeconds && retryAfterSeconds > 0 ? Math.max(retryAfterSeconds, jittered) : jittered;
  return Math.min(3600, wanted);
}

function resultUrl(o: unknown): string | null {
  if (!o || typeof o !== "object") return null;
  const r = o as Record<string, unknown>;
  const u = r.url ?? r.link ?? r.permalink;
  return typeof u === "string" && isHttpsUrl(u) ? u : null;
}

// ---------------------------------------------------------------- one destination
export async function processTarget(row: TargetRow, post: PostInfo, deps: CoreDeps): Promise<TargetOutcome> {
  const { muapi, persist, now, random } = deps;
  const safe = (s: unknown) => redact(clip(s), ...(deps.secrets ?? []));
  const unknown = async (code: string, message: string): Promise<TargetOutcome> => {
    const ok = await persist({ status: "outcome_unknown", error_code: code, last_error: safe(message), locked_until: null });
    return ok ? { kind: "outcome_unknown", final: true, code, message } : { kind: "lease_lost", final: false };
  };
  const failed = async (code: string, message: string, kind: "failed" | "authorization_required" = "failed"): Promise<TargetOutcome> => {
    const ok = await persist({ status: kind, error_code: code, last_error: safe(message), locked_until: null });
    return ok ? { kind, final: true, code, message } : { kind: "lease_lost", final: false };
  };

  // ---------------- follow an accepted post (never re-send)
  if (row.request_id) return await follow(row, post, deps, /*first*/ true);

  // ---------------- submit
  if (row.submit_started_at) {
    // Should not be claimable, but if it ever is: a send may already have happened.
    return await unknown("outcome_unknown", "A previous attempt may already have sent this post, so it is unknown whether it went out. Check the platform before posting it again.");
  }
  const endpoint = PUBLISH_ENDPOINTS[row.platform];
  if (!endpoint) return await failed("unsupported_platform", "This destination is not a supported publish target.");
  if (!isHttpsUrl(post.media_url)) {
    return await failed("invalid_media", "The video file is no longer available, so it was not published. Schedule it again with the video.");
  }

  const body = buildPublishBody({ platform: row.platform, account_id: row.account_id, media_url: post.media_url, payload: row.payload, thumbnail_url: post.thumbnail_url });

  // The duplicate guard: persisted BEFORE the request.
  if (!(await persist({ submit_started_at: iso(now()) }))) return { kind: "lease_lost", final: false };

  let resp: MuapiResponse;
  try {
    resp = await muapi(endpoint, { method: "POST", body });
  } catch {
    return await unknown("outcome_unknown", "The request to MuAPI did not finish, so it is unknown whether the post went out. Check the platform before posting it again.");
  }

  const reqId = String(resp.data?.request_id ?? resp.data?.id ?? "");
  if (!resp.ok && !reqId) {
    const c = classifyPublishFailure(resp.status, row.attempts, row.max_attempts);
    if (c.kind === "retry") {
      const delay = retryDelaySeconds(row.attempts, resp.retryAfterSeconds, random);
      const ok = await persist({
        status: "retry_scheduled", error_code: c.code, last_error: safe(c.message), next_attempt_at: iso(now() + delay * 1000),
        submit_started_at: null, locked_until: null,
      });
      return ok ? { kind: "retry_scheduled", final: false, code: c.code, message: c.message, throttleSeconds: delay } : { kind: "lease_lost", final: false };
    }
    if (c.kind === "unknown") return await unknown(c.code, c.message);
    return await failed(c.code, c.message, c.kind === "authorization_required" ? "authorization_required" : "failed");
  }

  if (!reqId) {
    // 2xx without a request id: only an immediate "completed" reply is believable.
    const out = (resp.data as Record<string, unknown> | null)?.output ?? (resp.data as Record<string, unknown> | null)?.data;
    if (pollResultState(resp.data) === "done" && out) return await markPublished(row, post, deps, out);
    return await unknown("outcome_unknown", "MuAPI sent an unexpected reply. Check the platform before posting it again.");
  }

  // MuAPI took the post. From here on it is only followed.
  const accepted = await persist({
    status: "submitted", request_id: reqId, submitted_at: iso(now()), error_code: null, last_error: null,
    locked_until: iso(now() + 90_000),
  });
  if (!accepted) return { kind: "lease_lost", final: false };
  return await follow({ ...row, request_id: reqId, submitted_at: iso(now()) }, post, deps, /*first*/ false);
}

// One destination gets only a few lookups per run, so a result that stays pending cannot use up the whole run while other
// customers' due posts wait. The next check is ~45 seconds later (the next minute's run) and rotates fairly (see the claim order).
const MAX_LOOKUPS_PER_RUN = 4;
const RECHECK_AFTER_MS = 45_000;

async function follow(row: TargetRow, post: PostInfo, deps: CoreDeps, first: boolean): Promise<TargetOutcome> {
  const { muapi, persist, now, sleep } = deps;
  const safe = (s: unknown) => redact(clip(s), ...(deps.secrets ?? []));
  const rid = row.request_id as string;
  let firstLookup = first;
  let lookups = 0;

  // Applies on EVERY path, including lookups that keep failing: after this long without a final result the owner is told to check.
  const gaveUp = async (): Promise<TargetOutcome | null> => {
    if (!(row.submitted_at && now() - Date.parse(row.submitted_at) > POLL_GIVE_UP_MS)) return null;
    const ok = await persist({
      status: "outcome_unknown", error_code: "no_final_result", locked_until: null,
      last_error: "MuAPI never reported a final result for this post. Check the platform before posting it again.",
    });
    return ok ? { kind: "outcome_unknown", final: true, code: "no_final_result" } : { kind: "lease_lost", final: false };
  };

  while (now() < deadlineMinus(deps) && lookups < MAX_LOOKUPS_PER_RUN) {
    const expired = await gaveUp();
    if (expired) return expired;
    await sleep(firstLookup ? 800 : 2000);
    firstLookup = false;
    lookups += 1;
    let p: MuapiResponse;
    try {
      p = await muapi(`predictions/${encodeURIComponent(rid)}/result`);
    } catch {
      continue; // a failed lookup is not a rejection
    }
    if (!p.ok) {
      // MuAPI already accepted this post. A lookup that cannot succeed (401/403/404...) does not mean it was rejected: keep the
      // request id, mark the outcome unknown so no retry can send it again. Throttling and 5xx just try again.
      if (p.status !== 429 && p.status < 500) {
        const ok = await persist({
          status: "outcome_unknown", error_code: "lookup_failed", locked_until: null,
          last_error: safe(`${describeHttp(p.status)} The post was already sent, so it may still go live. Check the platform.`),
        });
        return ok ? { kind: "outcome_unknown", final: true, code: "lookup_failed" } : { kind: "lease_lost", final: false };
      }
      continue;
    }
    const state = pollResultState(p.data);
    if (state === "done") return await markPublished(row, post, deps, (p.data as Record<string, unknown>).output ?? p.data);
    if (state === "failed" || state === "cancelled") {
      const raw = (p.data as Record<string, unknown> | null)?.error;
      const msg = state === "cancelled"
        ? "The platform cancelled this post, so it was not published."
        : clip(typeof raw === "string" ? raw : (raw as { message?: string } | undefined)?.message || "The platform did not accept this post.", 300);
      const ok = await persist({ status: "failed", error_code: "platform_rejected", last_error: safe(msg), locked_until: null });
      return ok ? { kind: "failed", final: true, code: "platform_rejected", message: msg } : { kind: "lease_lost", final: false };
    }
  }
  const expired = await gaveUp();
  if (expired) return expired;
  // Out of lookups (or time) for this run: stays 'submitted' and is checked again on a later run. It is never re-sent.
  const ok = await persist({ locked_until: iso(now() + RECHECK_AFTER_MS) });
  return ok ? { kind: "submitted", final: false } : { kind: "lease_lost", final: false };
}

/** Leave time for the final writes: follow() stops starting lookups a few seconds before the deadline. */
function deadlineMinus(deps: CoreDeps): number {
  return deps.deadline - 4_000;
}

async function markPublished(row: TargetRow, post: PostInfo, deps: CoreDeps, out: unknown): Promise<TargetOutcome> {
  const { persist, now } = deps;
  const url = resultUrl(out);
  const videoId = row.platform === "youtube" ? (extractYoutubeVideoId(url) ?? extractYoutubeVideoId((out as Record<string, unknown> | null)?.video_id)) : null;
  const result: Record<string, unknown> = { ...(row.result ?? {}), ...(videoId ? { video_id: videoId } : {}) };
  const ok = await persist({
    status: "published", post_url: url, published_at: iso(now()), error_code: null, last_error: null,
    result, locked_until: null,
  });
  if (!ok) return { kind: "lease_lost", final: false };
  if (row.platform === "youtube" && post.thumbnail_url) await youtubeThumbnail({ ...row, result }, post, deps);
  return { kind: "published", final: true, url };
}

// A custom YouTube thumbnail is a SECOND call after the video exists. The post is already live, so nothing here can fail the
// destination: the outcome is recorded in result.thumb ('set' | 'failed'). The attempt is marked BEFORE the call, so an interrupted
// run is never repeated blindly.
async function youtubeThumbnail(row: TargetRow, post: PostInfo, deps: CoreDeps): Promise<void> {
  const { muapi, persist, now, sleep } = deps;
  const base = { ...(row.result ?? {}) };
  const record = (extra: Record<string, unknown>) => persist({ result: { ...base, ...extra } });
  const fail = (why: string) => record({ thumb: "failed", thumb_error: why });
  const videoId = base.video_id as string | undefined;
  if (!videoId) { await fail("YouTube did not return the video ID, so the thumbnail was not set. Set it in YouTube Studio."); return; }
  if (!isHttpsUrl(post.thumbnail_url)) { await fail("The thumbnail is not a public https link, so it was not set."); return; }
  if (now() > deps.deadline - 8_000) { await fail("The thumbnail step did not run in time. Set it in YouTube Studio."); return; }
  if (!(await record({ thumb: "submitting" }))) return;
  try {
    const t = await muapi("youtube-set-thumbnail", {
      method: "POST", body: { account_id: Number(row.account_id), video_id: videoId, thumbnail_url: post.thumbnail_url },
    });
    const id = String(t.data?.request_id ?? t.data?.id ?? "");
    if (!t.ok && !id) { await fail(`The thumbnail could not be set (${describeHttp(t.status)}). JPEG or PNG under 2 MB; custom thumbnails need a verified YouTube channel.`); return; }
    if (!id) { await record({ thumb: "set" }); return; }
    for (let i = 0; i < 4 && now() < deps.deadline - 2_000; i++) {
      await sleep(2000);
      let p: MuapiResponse;
      try { p = await muapi(`predictions/${encodeURIComponent(id)}/result`); } catch { continue; }
      const st = pollResultState(p.data);
      if (p.ok && st === "done") { await record({ thumb: "set" }); return; }
      if (p.ok && (st === "failed" || st === "cancelled")) { await fail("YouTube did not accept the thumbnail (JPEG or PNG under 2 MB; custom thumbnails need a verified YouTube channel)."); return; }
    }
    await fail("The thumbnail was sent but YouTube has not confirmed it yet. Check YouTube Studio.");
  } catch {
    await fail("The thumbnail request did not finish, so it is unknown whether it was set. Check YouTube Studio.");
  }
}

// ---------------------------------------------------------------- notifications
const PLATFORM_LABEL: Record<SchedulePlatform, string> = { youtube: "YouTube", tiktok: "TikTok", instagram: "Instagram", facebook: "Facebook" };

export interface OwnerNotification {
  clerk_user_id: string;
  type: "post_published" | "post_failed";
  title: string;
  summary: string;
  dedupe_key: string;
  metrics: Record<string, unknown>;
}

export function notificationFor(row: TargetRow, outcome: TargetOutcome): OwnerNotification | null {
  if (!outcome.final) return null;
  const label = PLATFORM_LABEL[row.platform];
  if (outcome.kind === "published") {
    return {
      clerk_user_id: row.clerk_user_id, type: "post_published", dedupe_key: `target:${row.id}:published`,
      title: `Your ${label} post is live`, summary: `Your scheduled ${label} post was published.${outcome.url ? " Open it from your scheduled posts." : ""}`,
      metrics: { target_id: row.id, post_id: row.post_id, platform: row.platform, url: outcome.url ?? null },
    };
  }
  const needsYou = outcome.kind === "authorization_required" || outcome.kind === "outcome_unknown";
  return {
    clerk_user_id: row.clerk_user_id, type: "post_failed", dedupe_key: `target:${row.id}:${outcome.kind}`,
    title: needsYou ? `Your ${label} post needs your attention` : `Your ${label} post could not be published`,
    summary: clip(outcome.message || (needsYou ? "Please check this post." : "The post failed."), 500),
    metrics: { target_id: row.id, post_id: row.post_id, platform: row.platform, code: outcome.code ?? outcome.kind },
  };
}

// ---------------------------------------------------------------- one worker pass
export interface WorkerDb {
  state(): Promise<{ paused: boolean }>;
  recoverStuck(): Promise<{ outcome_unknown: number; released: number }>;
  claim(limit: number, leaseSeconds: number, worker: string): Promise<TargetRow[]>;
  loadPost(postId: string): Promise<PostInfo | null>;
  readKey(userId: string): Promise<string | null>;
  /** Lease-guarded write for one destination. */
  update(targetId: string, worker: string, patch: TargetPatch): Promise<boolean>;
  release(targetId: string, nextIso?: string): Promise<void>;
  refreshPost(postId: string): Promise<void>;
  notify(n: OwnerNotification): Promise<void>;
  /** Delete the stored key of any owner who revoked and has nothing in flight. */
  sweepKeys(): Promise<number>;
  /** Delete uploaded files nothing can publish any more (bounded). Returns how many files were removed. */
  sweepMedia(limit: number): Promise<number>;
}

export interface PassDeps {
  workerId: string;
  budgetMs: number;
  now: () => number;
  sleep: (ms: number) => Promise<void>;
  random: () => number;
  /** Builds a MuAPI caller for one customer's key. */
  muapiFor: (key: string) => MuapiCall;
  batchSize?: number;
  leaseSeconds?: number;
  /** Pause between submissions (provider courtesy). */
  spacingMs?: number;
}

export interface PassSummary {
  paused: boolean;
  recovered: { outcome_unknown: number; released: number };
  claimed: number;
  outcomes: Record<string, number>;
  released: number;
  keysDeleted: number;
  mediaDeleted: number;
  stoppedEarly: boolean;
}

export async function runWorkerPass(db: WorkerDb, d: PassDeps): Promise<PassSummary> {
  const started = d.now();
  const deadline = started + d.budgetMs;
  const summary: PassSummary = {
    paused: false, recovered: { outcome_unknown: 0, released: 0 }, claimed: 0, outcomes: {}, released: 0, keysDeleted: 0, mediaDeleted: 0, stoppedEarly: false,
  };
  const count = (k: string) => { summary.outcomes[k] = (summary.outcomes[k] ?? 0) + 1; };

  if ((await db.state()).paused) { summary.paused = true; return summary; }
  summary.recovered = await db.recoverStuck();

  const keys = new Map<string, string | null>();
  let throttledUntil = 0;

  while (d.now() < deadline - 8_000) {
    const batch = await db.claim(d.batchSize ?? 10, d.leaseSeconds ?? 90, d.workerId);
    if (batch.length === 0) break;
    summary.claimed += batch.length;

    for (let i = 0; i < batch.length; i++) {
      const row = batch[i];
      const submitting = !row.request_id;
      // out of time, or MuAPI asked us to back off: hand the untouched ones back WITHOUT consuming an attempt
      if (d.now() >= deadline - 8_000 || (submitting && d.now() < throttledUntil)) {
        if (submitting) {
          await db.release(row.id, d.now() < throttledUntil ? new Date(throttledUntil).toISOString() : undefined);
          summary.released++;
        }
        summary.stoppedEarly = true;
        continue;
      }

      const post = await db.loadPost(row.post_id);
      const persist = (patch: TargetPatch) => db.update(row.id, d.workerId, patch);
      if (!post) {
        await persist({ status: "failed", error_code: "post_missing", last_error: "The post was removed.", locked_until: null });
        count("failed");
        continue;
      }

      if (!keys.has(row.clerk_user_id)) keys.set(row.clerk_user_id, await db.readKey(row.clerk_user_id));
      const key = keys.get(row.clerk_user_id) ?? null;
      if (!key) {
        if (submitting) {
          await persist({
            status: "authorization_required", error_code: "no_key", locked_until: null,
            last_error: "Automatic publishing is not authorized, so this post was not sent. Authorize it again to resume.",
          });
          count("authorization_required");
        } else {
          await persist({ locked_until: new Date(d.now() + 10 * 60_000).toISOString() }); // keep following later
        }
        await db.refreshPost(row.post_id);
        continue;
      }

      const outcome = await processTarget(row, post, {
        muapi: d.muapiFor(key), persist, now: d.now, sleep: d.sleep, random: d.random, deadline, secrets: [key],
      });
      count(outcome.kind);
      if (outcome.kind === "lease_lost") continue;
      if (outcome.throttleSeconds) throttledUntil = Math.max(throttledUntil, d.now() + outcome.throttleSeconds * 1000);
      await db.refreshPost(row.post_id);
      const note = notificationFor(row, outcome);
      if (note) { try { await db.notify(note); } catch { /* notifications never affect publishing */ } }
      if (submitting && d.spacingMs) await d.sleep(d.spacingMs);
    }
    // Out of time, or MuAPI asked for a pause: stop claiming. (Handed-back rows must not be claimed again in this same run.)
    if (summary.stoppedEarly) break;
  }

  summary.keysDeleted = await db.sweepKeys();
  // Housekeeping only when there is time left: never at the cost of a due post.
  if (d.now() < deadline - 6_000) {
    try { summary.mediaDeleted = await db.sweepMedia(50); } catch { /* retried on the next run */ }
  }
  return summary;
}

// ---------------------------------------------------------------- run record
// One row per worker run goes into public.scheduler_runs (via record_scheduler_run) so the admin page can show when the worker last
// ran, how long it took and whether it failed. Numbers only, plus a short sanitized error: never a key, a caption or a media address.
export interface RunRecord {
  started_at: string;
  duration_ms: number;
  ok: boolean;
  paused: boolean;
  claimed: number;
  recovered_unknown: number;
  recovered_released: number;
  released: number;
  keys_deleted: number;
  media_deleted: number;
  stopped_early: boolean;
  outcomes: Record<string, number>;
  error: string | null;
}

export function runRecord(
  startedMs: number,
  endedMs: number,
  result: { summary: PassSummary } | { error: unknown },
): RunRecord {
  const base = {
    started_at: new Date(startedMs).toISOString(),
    duration_ms: Math.max(0, Math.round(endedMs - startedMs)),
  };
  if ("summary" in result) {
    const s = result.summary;
    return {
      ...base, ok: true, paused: s.paused, claimed: s.claimed,
      recovered_unknown: s.recovered.outcome_unknown, recovered_released: s.recovered.released,
      released: s.released, keys_deleted: s.keysDeleted, media_deleted: s.mediaDeleted, stopped_early: s.stoppedEarly,
      outcomes: s.outcomes, error: null,
    };
  }
  // A run that threw is stored as a fixed code, never the error text: a top-level failure (database, storage, MuAPI) happens outside the
  // per-destination redaction, so its message could carry something it should not. The detail goes to the function log, redacted.
  return {
    ...base, ok: false, paused: false, claimed: 0, recovered_unknown: 0, recovered_released: 0, released: 0, keys_deleted: 0,
    media_deleted: 0, stopped_early: false, outcomes: {}, error: "run_failed",
  };
}
