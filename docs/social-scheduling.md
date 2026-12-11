# Social scheduling (Supabase)

MuAPI's publish endpoints are immediate-only, so SmartVideo AI schedules posts itself and calls MuAPI when each post is due,
using the customer's own MuAPI key. One shared worker serves every customer.

```
Supabase Cron (every minute)
  -> public.run_social_schedule_worker()      wakes the function only if the scheduler is not paused AND something is due
  -> Edge Function social-schedule-worker      recover abandoned work, claim due destinations, publish, follow, notify
       -> MuAPI {platform}-publish             with that customer's key read from Supabase Vault
```

The browser talks only to the Edge Function `social-schedule` (create, cancel, authorize, revoke, status) and reads its own
rows directly (row-level security on the Clerk user id).

## Data model

| Table | Purpose |
|---|---|
| `scheduled_posts` | One post: media, title/caption, time zone, derived status (`scheduled`, `publishing`, `posted`, `partial`, `failed`, `cancelled`, `draft`). |
| `scheduled_post_targets` | One row per destination (platform + connected account). Own status, attempts, lease, MuAPI request id, result URL, error. One destination failing never blocks another. |
| `social_schedule_keys` | Pointer to the customer's MuAPI key in Supabase Vault. The key itself is never in `scheduled_posts`, never returned to the browser, never logged. |
| `scheduler_settings` | One row: global `paused` switch and the `legacy_netlify_worker_enabled` gate. |

Destination states: `scheduled`, `processing`, `submitted`, `published`, `retry_scheduled`, `failed`, `cancelled`,
`authorization_required`, `outcome_unknown`.

## Duplicate-publication rules (a missed post is recoverable; a duplicate public post is not)

1. A destination is claimed atomically (`FOR UPDATE SKIP LOCKED`) and given a lease.
2. `submit_started_at` is written **before** MuAPI is called. If a run dies after that without a request id, recovery marks
   the destination `outcome_unknown`. It is never sent again automatically, by the worker or by an administrator tool.
3. Network errors, timeouts and 5xx other than 503 are `outcome_unknown`, not retried.
4. Only 429 and 503 retry (2/4/8 minutes, capped at 30, +/-20% jitter, `Retry-After` honoured, at most 3 attempts).
5. 401/402/403/404/409 are never retried: they tell the owner what to fix (key, balance, account).
6. Once MuAPI returns a request id the post is only polled. A failed lookup is `outcome_unknown`, never a rejection.
7. A write from a run that lost its lease is refused.
8. `client_request_id` makes creating a post idempotent (double click / retry never creates a second post).

## Secrets and configuration

| Where | Name | Purpose |
|---|---|---|
| Edge Function secret | `SOCIAL_SCHEDULE_CRON_SECRET` | Shared secret the cron wake sends in `x-cron-secret`. |
| Supabase Vault | `social_schedule_cron_secret` | Same value, read by `run_social_schedule_worker()`. |
| Supabase Vault (optional) | `social_schedule_worker_url` | Overrides the default function URL (previews / staging). |
| Edge Function secret (optional) | `MUAPI_BASE_URL` | Defaults to `https://api.muapi.ai`. |

No customer key is ever configured here: each customer's key is saved through the `social-schedule` function with their
explicit consent, and removed when they revoke and nothing is left in flight.

## Deploying and cutting over (production)

The migration is safe to apply first: the new scheduler starts **paused**, the cron job is created **inactive**, and the old
Netlify worker keeps working until step 7. Use the scripts in `supabase/cutover/`.

1. Apply `20261211120000_social_scheduling_consolidation.sql`. Record `01_precheck.sql` output before and after.
2. Recheck pending and in-flight posts (precheck sections 1–3). Take a backup / point-in-time-recovery marker.
3. Deploy the Edge Functions `social-schedule` and `social-schedule-worker`.
4. Set `SOCIAL_SCHEDULE_CRON_SECRET` (functions) and `social_schedule_cron_secret` (Vault), same value.
5. Verify the worker in non-publishing mode: call it with the secret while paused; it must answer `{"ok":true,"paused":true}`.
6. Pause (already paused) — run `02_pause_and_freeze_legacy.sql`.
7. Disable the Netlify `scheduled-publish` timer in Netlify. Confirm the old worker claims nothing.
8. Run `03_enable_supabase_worker.sql`, then confirm exactly one scheduling cron job is active.
9. Run `04_resume.sql`.
10. With explicitly authorized test accounts and approved test content, schedule a post a few minutes out, close the browser,
    and confirm it publishes once.

Rollback: `supabase/cutover/05_rollback.sql`.

## Cost

One cron wake per minute is at most 43,200 database invocations a month, but the function is only called when something is
due and the scheduler is not paused, so an idle queue costs the cron query only. Each customer's publishing is charged to
their own MuAPI account. No scheduling subscription, no server that stays running.
