-- Scheduler administration: a record of every worker run, an audit log for pause/resume, and the overview report behind the admin page.
--
-- Everything here is SERVICE ROLE ONLY (the Netlify function admin-scheduler calls it after checking the signed-in Clerk user against
-- ADMIN_CLERK_USER_IDS). Nothing here reads, returns or logs a customer's MuAPI key: the report has counts and sanitized error codes
-- only. Nothing here can change a destination: an admin can pause and resume the scheduler, and that is all. In particular there is no
-- admin function that retries, re-sends or resolves an outcome_unknown destination; only its owner can mark it published or not.
--
-- The worker is only woken when there is work (public.run_social_schedule_worker), so one row per run costs nothing while the queue
-- is empty. Rows older than 30 days are removed as new ones are written.
-- Safe to run more than once.

-- ---------------------------------------------------------------- worker runs
create table if not exists public.scheduler_runs (
  id bigserial primary key,
  started_at timestamptz not null default now(),
  duration_ms integer not null default 0 check (duration_ms >= 0),
  ok boolean not null,
  paused boolean not null default false,
  claimed integer not null default 0 check (claimed >= 0),
  recovered_unknown integer not null default 0 check (recovered_unknown >= 0),
  recovered_released integer not null default 0 check (recovered_released >= 0),
  released integer not null default 0 check (released >= 0),
  keys_deleted integer not null default 0 check (keys_deleted >= 0),
  media_deleted integer not null default 0 check (media_deleted >= 0),
  stopped_early boolean not null default false,
  outcomes jsonb not null default '{}'::jsonb check (jsonb_typeof(outcomes) = 'object' and pg_column_size(outcomes) < 2048),
  error text check (error is null or char_length(error) <= 300)
);
create index if not exists scheduler_runs_started_idx on public.scheduler_runs (started_at desc);
alter table public.scheduler_runs enable row level security;
revoke all on public.scheduler_runs from public, anon, authenticated;
grant select, insert, delete on public.scheduler_runs to service_role;
grant usage, select on sequence public.scheduler_runs_id_seq to service_role;

-- Called by the worker at the end of a run (best effort: a failure to record never fails a run). Values are clamped, never trusted.
create or replace function public.record_scheduler_run(p jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare
  keep jsonb := '{}'::jsonb;
begin
  if jsonb_typeof(p -> 'outcomes') = 'object' and pg_column_size(p -> 'outcomes') < 2048 then keep := p -> 'outcomes'; end if;
  insert into public.scheduler_runs (
    started_at, duration_ms, ok, paused, claimed, recovered_unknown, recovered_released, released, keys_deleted, media_deleted,
    stopped_early, outcomes, error)
  values (
    coalesce(nullif(p ->> 'started_at', '')::timestamptz, now()),
    least(greatest(coalesce(nullif(p ->> 'duration_ms', '')::integer, 0), 0), 3600000),
    coalesce((p ->> 'ok')::boolean, false),
    coalesce((p ->> 'paused')::boolean, false),
    least(greatest(coalesce(nullif(p ->> 'claimed', '')::integer, 0), 0), 100000),
    least(greatest(coalesce(nullif(p ->> 'recovered_unknown', '')::integer, 0), 0), 100000),
    least(greatest(coalesce(nullif(p ->> 'recovered_released', '')::integer, 0), 0), 100000),
    least(greatest(coalesce(nullif(p ->> 'released', '')::integer, 0), 0), 100000),
    least(greatest(coalesce(nullif(p ->> 'keys_deleted', '')::integer, 0), 0), 100000),
    least(greatest(coalesce(nullif(p ->> 'media_deleted', '')::integer, 0), 0), 100000),
    coalesce((p ->> 'stopped_early')::boolean, false),
    keep,
    left(nullif(btrim(coalesce(p ->> 'error', '')), ''), 300));
  -- retention: a bounded, indexed clean-up as new rows arrive
  delete from public.scheduler_runs
   where id in (select id from public.scheduler_runs where started_at < now() - interval '30 days' order by started_at limit 500);
end $$;

-- ---------------------------------------------------------------- admin audit log
create table if not exists public.scheduler_admin_log (
  id bigserial primary key,
  at timestamptz not null default now(),
  admin text not null check (char_length(admin) between 1 and 120),
  action text not null check (action in ('pause', 'resume')),
  reason text check (reason is null or char_length(reason) <= 300),
  was_paused boolean not null
);
create index if not exists scheduler_admin_log_at_idx on public.scheduler_admin_log (at desc);
alter table public.scheduler_admin_log enable row level security;
revoke all on public.scheduler_admin_log from public, anon, authenticated;
grant select, insert on public.scheduler_admin_log to service_role;
grant usage, select on sequence public.scheduler_admin_log_id_seq to service_role;

-- The only thing an administrator can change: stop or restart scheduled publishing. Every use is logged with who and why.
-- Pausing needs a reason. Resuming is refused while the old Netlify worker is still enabled, so two workers can never both publish.
create or replace function public.admin_set_scheduler_paused(p_admin text, p_paused boolean, p_reason text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  who text := nullif(btrim(coalesce(p_admin, '')), '');
  why text := nullif(btrim(coalesce(p_reason, '')), '');
  was boolean;
  legacy boolean;
begin
  if who is null then raise exception 'An administrator is required.'; end if;
  if p_paused and (why is null or char_length(why) < 3) then raise exception 'A reason is required to pause scheduled publishing.'; end if;
  select paused, legacy_netlify_worker_enabled into was, legacy from public.scheduler_settings where id = 1 for update;
  if not p_paused and legacy then
    raise exception 'The old Netlify scheduler is still enabled. Turn it off first (cutover step 2), so only one worker can publish.';
  end if;
  insert into public.scheduler_admin_log (admin, action, reason, was_paused)
  values (left(who, 120), case when p_paused then 'pause' else 'resume' end, left(why, 300), coalesce(was, true));
  return public.set_scheduler_paused(p_paused, why, left(who, 120));
end $$;

-- ---------------------------------------------------------------- overview report
-- Counts and sanitized codes only. No keys, no key ids, no caption or media addresses, no customer ids (a short masked prefix at most).
create or replace function public.scheduler_admin_overview()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  cron_active boolean;
  media jsonb := jsonb_build_object('objects', null, 'bytes', null);
begin
  if to_regclass('cron.job') is not null then
    execute 'select active from cron.job where jobname = ''social-schedule-worker''' into cron_active;
  end if;
  if to_regclass('storage.objects') is not null then
    execute $q$select jsonb_build_object('objects', count(*), 'bytes', coalesce(sum(nullif(metadata ->> 'size', '')::bigint), 0))
               from storage.objects where bucket_id = 'scheduled-media'$q$ into media;
  end if;

  return jsonb_build_object(
    'generated_at', now(),
    'scheduler', (select jsonb_build_object('paused', paused, 'paused_reason', paused_reason, 'paused_at', paused_at, 'paused_by', paused_by,
                                            'legacy_netlify_worker_enabled', legacy_netlify_worker_enabled)
                    from public.scheduler_settings where id = 1),
    'worker', (select jsonb_build_object(
        'cron_job_active', cron_active,
        'last_run_at', max(started_at),
        'last_ok_run_at', max(started_at) filter (where ok),
        'last_error_at', max(started_at) filter (where not ok),
        'last_error', (select error from public.scheduler_runs where not ok order by started_at desc limit 1),
        'runs_24h', count(*) filter (where started_at > now() - interval '24 hours'),
        'errors_24h', count(*) filter (where not ok and started_at > now() - interval '24 hours'),
        'avg_duration_ms_24h', round(avg(duration_ms) filter (where started_at > now() - interval '24 hours'))::integer,
        'max_duration_ms_24h', max(duration_ms) filter (where started_at > now() - interval '24 hours'),
        'stopped_early_24h', count(*) filter (where stopped_early and started_at > now() - interval '24 hours'),
        'runs_30d', count(*) filter (where started_at > now() - interval '30 days'))
      from public.scheduler_runs),
    'queue', (select jsonb_build_object(
        'total', count(*),
        'due_now', count(*) filter (where status in ('scheduled', 'retry_scheduled') and next_attempt_at <= now()),
        'overdue_5m', count(*) filter (where status in ('scheduled', 'retry_scheduled') and next_attempt_at <= now() - interval '5 minutes'),
        'oldest_due_seconds', (extract(epoch from now() - min(next_attempt_at)
                                 filter (where status in ('scheduled', 'retry_scheduled') and next_attempt_at <= now())))::bigint,
        'upcoming', count(*) filter (where status in ('scheduled', 'retry_scheduled') and next_attempt_at > now()),
        'retrying', count(*) filter (where status = 'retry_scheduled'),
        'in_flight', count(*) filter (where status in ('processing', 'submitted')),
        -- processing with a lease that ran out two minutes ago, or submitted to MuAPI and silent for 30 minutes
        'stuck', count(*) filter (where (status = 'processing' and locked_until < now() - interval '2 minutes')
                                     or (status = 'submitted' and updated_at < now() - interval '30 minutes')),
        'outcome_unknown', count(*) filter (where status = 'outcome_unknown'),
        'authorization_required', count(*) filter (where status = 'authorization_required'),
        'failed_24h', count(*) filter (where status = 'failed' and updated_at > now() - interval '24 hours'),
        'published_24h', count(*) filter (where status = 'published' and published_at > now() - interval '24 hours'),
        'at_last_attempt', count(*) filter (where status in ('scheduled', 'retry_scheduled', 'processing') and attempts >= max_attempts - 1 and attempts > 0),
        'by_status', coalesce((select jsonb_object_agg(status, n) from (select status, count(*) n from public.scheduled_post_targets group by status) s), '{}'::jsonb))
      from public.scheduled_post_targets),
    'owners', (select jsonb_build_object('with_pending', count(*), 'max_pending', coalesce(max(n), 0))
                 from (select clerk_user_id, count(*) n from public.scheduled_post_targets
                        where status in ('scheduled', 'retry_scheduled', 'processing', 'submitted', 'authorization_required')
                        group by clerk_user_id) o),
    'errors_24h', coalesce((select jsonb_agg(jsonb_build_object('code', code, 'count', n) order by n desc)
                              from (select coalesce(error_code, 'unknown') code, count(*) n from public.scheduled_post_targets
                                     where status in ('failed', 'authorization_required', 'outcome_unknown') and updated_at > now() - interval '24 hours'
                                     group by 1 order by n desc limit 10) e), '[]'::jsonb),
    'keys', (select jsonb_build_object('stored', count(*) filter (where revoked_at is null), 'revoked', count(*) filter (where revoked_at is not null))
               from public.social_schedule_keys),
    'media', media);
end $$;

-- The newest destinations that need a person: failed, waiting for the owner to reconnect, or with an unknown outcome.
-- The owner id is masked. There is deliberately NO failure text here: a platform's own reason (last_error) can echo what was sent, such as
-- a caption or a media address, and free text cannot be scrubbed reliably. An administrator gets the status and the error code; the
-- owner sees the full reason on their own post. This is read only: there is no admin action on these.
create or replace function public.scheduler_admin_recent_problems(p_limit integer default 25)
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(row_data order by updated desc), '[]'::jsonb) from (
    select updated_at as updated, jsonb_build_object(
      'id', id, 'platform', platform, 'status', status, 'error_code', error_code, 'attempts', attempts,
      'run_at', run_at, 'updated_at', updated_at, 'owner', left(clerk_user_id, 8) || '…') as row_data
      from public.scheduled_post_targets
     where status in ('failed', 'authorization_required', 'outcome_unknown')
     order by updated_at desc
     limit least(greatest(coalesce(p_limit, 25), 1), 50)) r;
$$;

revoke all on function public.record_scheduler_run(jsonb) from public, anon, authenticated;
revoke all on function public.admin_set_scheduler_paused(text, boolean, text) from public, anon, authenticated;
revoke all on function public.scheduler_admin_overview() from public, anon, authenticated;
revoke all on function public.scheduler_admin_recent_problems(integer) from public, anon, authenticated;
grant execute on function public.record_scheduler_run(jsonb) to service_role;
grant execute on function public.admin_set_scheduler_paused(text, boolean, text) to service_role;
grant execute on function public.scheduler_admin_overview() to service_role;
grant execute on function public.scheduler_admin_recent_problems(integer) to service_role;
