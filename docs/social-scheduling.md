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

## Durable media (videos and thumbnails)

MuAPI's upload links last one hour and a generated thumbnail exists only in the browser tab, so neither can wait days.
When a post is **scheduled**, the browser saves the video / thumbnail once into the private `scheduled-media` bucket:

1. `social-schedule` `prepare_upload` registers the file (type, size, per-user caps) and returns a one-time upload link for a
   **server-chosen** path `<owner id>/<uuid>.<ext>`. The browser never picks a path.
2. The browser uploads to that link, then `create` references it as `media_path` / `thumbnail_path`.
3. `create_scheduled_post` checks, in the database, that each file belongs to the caller, really exists in storage, is the right
   kind, and is not already used. "Not yours" and "does not exist" give the same answer.
4. When a destination becomes due, the worker **signs a fresh two-hour link** and sends that to MuAPI, so a link cannot expire
   before MuAPI fetches it. A file that is gone fails the destination with a clear message and nothing is sent; a missing
   thumbnail only means the post goes out without one.
5. Instagram's cover is the post's own thumbnail (signed at publish time); a hand-typed cover link wins. YouTube's custom
   thumbnail is applied right after the video is live. Facebook and TikTok take no thumbnail at publish time.

Videos already at a public link in our own storage are referenced, not copied. Any other link is fetched by the browser and
saved; a site that does not allow that is refused with a way forward rather than keeping a link that may expire.

Files are kept while any destination can still publish, then swept by the same worker (14 days after the last destination
finished, 1 day after a fully cancelled post, 24 hours for uploads that never became a post). Nothing referenced by an
unfinished destination is ever offered for deletion. Caps: 25 not-yet-attached uploads and 300 stored files per customer,
500 MB per video, 2 MB per thumbnail.

Nothing is uploaded or recorded when there is nothing to publish (an empty timeline or an empty media link is refused in the
browser, in the function and in the database).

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

## Calendar and queue (Smart Video Scheduler)

The page (`src/components/SmartVideoScheduler.js`, with `src/components/scheduler/` and `src/lib/schedulerCalendar.js`) shows one
item per **destination** in Month, Week, Day and Queue views, with platform / account / status filters, search, a time-zone
picker and a detail panel. Every change goes through the `social-schedule` Edge Function and a database function that locks the
row and re-checks its status, so the worker and the owner can never both act on the same destination (tested with 100
destinations claimed while being rescheduled).

| Action | Allowed from | Effect |
| --- | --- | --- |
| Drag / Reschedule | draft, scheduled, retry scheduled, authorization required | New time (>= 55 s, <= 91 days). Draft and authorization-required need an active key and count toward the 100-pending cap. |
| Edit | same | Merges the platform's own fields into the stored payload (allow-listed, size-limited). |
| Publish now | scheduled, retry scheduled, draft | Due immediately; the worker sends it on its next run. |
| Copy to draft | any | New draft that shares the stored media by reference (200-draft cap). Never sent until scheduled. |
| Cancel / delete | pending statuses and drafts | Releases the file once nothing else references it. |
| Retry | failed with `rate_limited`, `provider_unavailable` or `insufficient_credits` and no request id | Due in one minute. Everything else is refused. |
| Resolve unknown | outcome unknown | Owner confirms `published` (optional link) or `not_published`, which makes a draft with a new idempotency key. Never automatic. |

Processing, submitted and published destinations cannot be changed. Stored files are previewed through 1-hour signed links
issued per request to the owner only; the storage path is never sent to the browser.

**Rollback of this migration** (only after moving or deleting any `draft` destinations):
`drop function` the functions it creates (`reschedule_scheduled_target`, `update_scheduled_target`, `publish_scheduled_target_now`,
`duplicate_scheduled_post`, `retry_failed_target`, `resolve_unknown_target`, `scheduled_media_in_use_elsewhere`,
`scheduled_preview_paths`, `scheduler_target_projection`, `refresh_scheduled_post_time`), restore the previous
`cancel_scheduled_targets`, `refresh_scheduled_post_status`, `claim_scheduled_media_to_sweep` and `scheduled_media_sweep_due` from
`20261211130000`, and restore the targets status check without `draft`.

## Deploying and cutting over (production)

The migration is safe to apply first: the new scheduler starts **paused**, the cron job is created **inactive**, and the old
Netlify worker keeps working until step 7. Use the scripts in `supabase/cutover/`.

1. Apply `20261211120000_social_scheduling_consolidation.sql`, `20261211130000_scheduled_media_durable.sql` (creates the private
   `scheduled-media` bucket) and `20261211140000_scheduler_queue_actions.sql` (queue actions and the `draft` status). Record `01_precheck.sql` output before and after.
2. Recheck pending and in-flight posts (precheck sections 1–3). Take a backup / point-in-time-recovery marker.
3. Deploy the Edge Functions `social-schedule` and `social-schedule-worker`.
4. Set `SOCIAL_SCHEDULE_CRON_SECRET` (functions) and `social_schedule_cron_secret` (Vault), same value.
5. Verify the worker in non-publishing mode: call it with the secret while paused; it must answer `{"ok":true,"paused":true}`.
6. Pause (already paused) — run `02_pause_and_freeze_legacy.sql`.
7. Disable the Netlify `scheduled-publish` timer in Netlify. Confirm the old worker claims nothing.
   Then wait two minutes for any in-flight legacy run to finish and run `02b_import_legacy.sql`: it imports the legacy posts
   the first pass skipped because the old worker was still working on them (importing those earlier could publish twice). Its
   second query must return zero rows.
   **Credentials:** legacy MuAPI keys are encrypted with `SCHEDULER_KEY_SECRET` and cannot be moved into Vault from SQL, so owners
   of imported posts must authorize automatic publishing once more. Their waiting destinations show *Authorization required*; once
   they reconnect, future posts resume and already-due posts go out a minute later. A legacy post already sent to MuAPI cannot be
   followed without a key and is marked *Outcome unknown* (check the platform).
8. Run `03_enable_supabase_worker.sql`, then confirm exactly one scheduling cron job is active.
9. Run `04_resume.sql`.
10. With explicitly authorized test accounts and approved test content, schedule a post a few minutes out, close the browser,
    and confirm it publishes once.

Rollback: `supabase/cutover/05_rollback.sql`.

Rolling back the consolidation migration itself is optional and harmless to leave in place: it only adds tables and
service-role-only functions (including `import_legacy_scheduled_posts` and `idle_schedule_key_owners`). To remove them, drop those
functions after running `05_rollback.sql`; legacy rows are untouched except posts already imported (their destinations stay in
`scheduled_post_targets`, listed by section C of the rollback script).

## Cost

One cron wake per minute is at most 43,200 database invocations a month, but the function is only called when something is
due and the scheduler is not paused, so an idle queue costs the cron query only. Each customer's publishing is charged to
their own MuAPI account. No scheduling subscription, no server that stays running.
