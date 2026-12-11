// Client for scheduled social posts (see supabase/functions/social-schedule and
// social-schedule-worker). Muapi's publish endpoints are immediate-only, so a
// scheduled post is stored server-side and published at its time by ONE shared worker
// (Supabase Cron -> social-schedule-worker), using the owner's own Muapi key from Supabase Vault.
//
// Creating, cancelling and authorizing go through the Clerk-gated social-schedule function.
// Listing reads the owner's destinations directly (RLS on scheduled_post_targets).
//
// One scheduled post can have several destinations (platform + connected account). Each destination is published, retried
// and reported on its own, so one platform failing never blocks another. For the Scheduler screens every destination is
// returned as one row (the shape the screens already use).

import { supabase, primeSupabaseIdentity, getClerkSessionToken, getSupabaseAnonKey, getSupabaseUrl } from './supabase.js';
import { apiKeyManager } from './apiKeyManager.js';

export const SCHEDULE_PRESETS = [
  { id: 'now', label: 'Publish now' },
  { id: '1h', label: 'In 1 hour' },
  { id: '3h', label: 'In 3 hours' },
  { id: 'tomorrow', label: 'Tomorrow 9 AM' },
  { id: 'custom', label: 'Pick date & time' },
];

// Must stay in step with MIN_LEAD_SECONDS in supabase/functions/_shared/scheduledPosts.ts.
export const MIN_LEAD_MS = 60 * 1000;

/**
 * Resolve a preset (or a `datetime-local` value for 'custom') to a Date.
 * Returns null for 'now' (publish immediately) and for unusable input.
 */
export function resolveScheduleTime(presetId, customValue, now = new Date()) {
  switch (presetId) {
    case '1h':
      return new Date(now.getTime() + 60 * 60 * 1000);
    case '3h':
      return new Date(now.getTime() + 3 * 60 * 60 * 1000);
    case 'tomorrow': {
      const d = new Date(now);
      d.setDate(d.getDate() + 1);
      d.setHours(9, 0, 0, 0);
      return d;
    }
    case 'custom': {
      if (!customValue) return null;
      const d = new Date(customValue); // datetime-local is parsed in local time
      return Number.isNaN(d.getTime()) ? null : d;
    }
    default:
      return null;
  }
}

/** Null when the time is acceptable, otherwise a message to show the user. */
export function validateScheduleTime(date, now = new Date()) {
  if (!date) return 'Choose a date and time.';
  if (date.getTime() - now.getTime() < MIN_LEAD_MS) return 'Pick a time at least a minute from now.';
  if (date.getTime() - now.getTime() > 90 * 24 * 60 * 60 * 1000) return 'Posts can be scheduled up to 90 days ahead.';
  return null;
}

export async function callScheduleFunction(body) {
  const anon = getSupabaseAnonKey();
  const clerkToken = await getClerkSessionToken();
  const res = await fetch(`${getSupabaseUrl()}/functions/v1/social-schedule`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${clerkToken || anon}`,
      ...(anon ? { apikey: anon } : {}),
    },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (res.status === 401) throw new Error('Please sign in to schedule posts.');
  if (res.status === 403) throw new Error('Scheduling is part of SmartVideo AI. Upgrade your plan to schedule posts.');
  if (!res.ok) throw new Error(data?.error || `Could not complete the request (${res.status}).`);
  return data;
}

function newClientRequestId() {
  try {
    if (globalThis.crypto?.randomUUID) return `req_${globalThis.crypto.randomUUID()}`;
  } catch { /* fall through */ }
  return `req_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 12)}`;
}

export function browserTimeZone() {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    return 'UTC';
  }
}

/**
 * Schedule a post for one destination (or several: pass `targets`).
 *
 * `payload` is what buildPayload() in SocialPublishModal sends to `${platform}-publish` minus account_id/media_url
 * (those are top-level). `authorizeUnattended` MUST be true: it is the customer's explicit permission to publish with
 * their Muapi key while they are away. Without it nothing is sent to the server.
 * `clientRequestId` makes the call safe to repeat (double click, retry): the same id never creates a second post.
 */
export async function createScheduledPost({
  platform, accountId, targets, mediaUrl, mediaPath, mediaType, thumbnailUrl, thumbnailPath, runAt, payload,
  title, description, caption, hashtags, timeZone, studio, authorizeUnattended, clientRequestId,
}) {
  if (authorizeUnattended !== true) {
    throw new Error('Allow SmartVideo to publish for you while you are away to schedule this post.');
  }
  // Nothing to publish (e.g. an empty timeline): stop here, before any request, upload or record exists.
  if (!mediaPath && !mediaUrl) throw new Error('Choose a video to publish before scheduling.');
  const muapiKey = apiKeyManager.getMuapiKey();
  if (!muapiKey) throw new Error('Add your Muapi key in Settings so the post can be published at the scheduled time.');
  const destinations = Array.isArray(targets) && targets.length
    ? targets
    : [{ platform, account_id: Number(accountId), payload: payload || {} }];
  const { post, targets: saved } = await callScheduleFunction({
    action: 'create',
    client_request_id: clientRequestId || newClientRequestId(),
    media_url: mediaUrl || undefined,
    media_path: mediaPath || undefined,
    media_type: mediaType === 'image' ? 'image' : 'video',
    thumbnail_url: thumbnailUrl || null,
    thumbnail_path: thumbnailPath || undefined,
    title: title || undefined,
    description: description || undefined,
    caption: caption || undefined,
    hashtags: Array.isArray(hashtags) ? hashtags : undefined,
    scheduled_for: runAt.toISOString(),
    time_zone: timeZone || browserTimeZone(),
    studio: studio || undefined,
    targets: destinations,
    muapi_api_key: muapiKey,
    authorize_unattended: true,
  });
  return { ...post, targets: saved || [] };
}

/** Cancel one destination (`{ targetId }`) or every unsent destination of a post (`{ postId }`). A bare string is a target id. */
export async function cancelScheduledPost(ref) {
  const arg = typeof ref === 'string' ? { targetId: ref } : ref || {};
  return callScheduleFunction({ action: 'cancel', target_id: arg.targetId, post_id: arg.postId });
}

/** Stop unattended publishing: unsent posts are flagged "needs authorization", the stored key is deleted once nothing needs it. */
export async function revokeScheduleKey() {
  return callScheduleFunction({ action: 'revoke_key' });
}

/** Store the key again (with explicit consent) and resume the posts that were waiting for it. */
export async function authorizeScheduling() {
  const muapiKey = apiKeyManager.getMuapiKey();
  if (!muapiKey) throw new Error('Add your Muapi key in Settings first.');
  return callScheduleFunction({ action: 'authorize', muapi_api_key: muapiKey, authorize_unattended: true });
}

export async function getScheduleAuthorization() {
  const { authorized } = await callScheduleFunction({ action: 'status' });
  return !!authorized;
}

const TARGET_COLUMNS = [
  'id', 'post_id', 'platform', 'account_id', 'status', 'run_at', 'attempts', 'max_attempts', 'next_attempt_at',
  'error_code', 'last_error', 'post_url', 'result', 'published_at', 'created_at',
  'scheduled_posts(media_url, thumbnail_url, title, caption, hashtags, time_zone, studio)',
].join(', ');

/** One destination row -> the row shape the Scheduler screens use (payload.title/caption, error, result.output.url). */
export function mapTargetRow(r) {
  const parent = r.scheduled_posts || {};
  const result = { ...(r.result || {}) };
  if (r.post_url) result.output = { ...(result.output || {}), url: r.post_url };
  if (result.thumb === 'failed') result.thumbnail = 'failed';
  return {
    id: r.id,
    post_id: r.post_id,
    platform: r.platform,
    account_id: r.account_id,
    status: r.status,
    run_at: r.run_at,
    next_attempt_at: r.next_attempt_at,
    attempts: r.attempts,
    max_attempts: r.max_attempts,
    error: r.last_error || null,
    error_code: r.error_code || null,
    media_url: parent.media_url || null,
    thumbnail_url: parent.thumbnail_url || null,
    time_zone: parent.time_zone || null,
    payload: { title: parent.title || undefined, caption: parent.caption || undefined, ...(r.payload || {}) },
    result,
    published_at: r.published_at,
    created_at: r.created_at,
  };
}

export async function listScheduledPosts({ limit = 200 } = {}) {
  await primeSupabaseIdentity(supabase);
  const { data, error } = await supabase
    .from('scheduled_post_targets')
    .select(TARGET_COLUMNS)
    .order('run_at', { ascending: true })
    .limit(limit);
  if (error) throw new Error(error.message || 'Could not load scheduled posts.');
  return (data || []).map(mapTargetRow);
}

export const STATUS_LABELS = {
  scheduled: 'Scheduled',
  retry_scheduled: 'Retry scheduled',
  publishing: 'Publishing…',
  processing: 'Publishing…',
  submitted: 'Submitted',
  published: 'Published',
  failed: 'Failed',
  cancelled: 'Cancelled',
  authorization_required: 'Authorization required',
  outcome_unknown: 'Outcome unknown',
  draft: 'Draft',
};

/** Statuses the owner may still cancel (the server enforces the same rule). */
export const CANCELLABLE_STATUSES = ['scheduled', 'retry_scheduled', 'authorization_required'];
