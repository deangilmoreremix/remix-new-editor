-- Durable media for scheduled posts (social scheduling 2/5).
--
-- MuAPI's upload links last ONE HOUR, and a generated thumbnail is a browser-only data: URL, so neither can wait days for a
-- scheduled post. At schedule time the browser uploads the video / thumbnail ONCE into a private bucket (through a signed
-- upload link the social-schedule function issues for a server-chosen path under the caller's own id). The worker signs a
-- fresh read link at the moment each destination is due, so a link can never expire before MuAPI fetches it.
--
--   public.scheduled_media   one row per uploaded file: owner, path, kind, size, the post it belongs to
--   bucket scheduled-media   private; no client policies (only signed upload links and the service role can touch it)
--
-- Files are kept while any destination can still publish, then swept (14 days after the last destination finished, 1 day
-- after a fully cancelled post, 24 hours for uploads that never became a post). Nothing is deleted while it is referenced
-- by a destination that has not finished.

do $$
begin
  if to_regclass('public.scheduled_post_targets') is null then
    raise exception 'apply 20261211120000_social_scheduling_consolidation.sql first';
  end if;
  if to_regclass('storage.objects') is null then
    raise exception 'Supabase Storage is required';
  end if;
end $$;

-- ---------------------------------------------------------------- bucket (private)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('scheduled-media', 'scheduled-media', false, 524288000,
        array['video/mp4', 'video/quicktime', 'video/webm', 'image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update
  set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

-- ---------------------------------------------------------------- posts may reference an uploaded file instead of a link
alter table public.scheduled_posts
  add column if not exists media_path text check (media_path is null or char_length(media_path) <= 200),
  add column if not exists thumbnail_path text check (thumbnail_path is null or char_length(thumbnail_path) <= 200);
alter table public.scheduled_posts alter column media_url drop not null;
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'scheduled_posts_has_media') then
    alter table public.scheduled_posts
      add constraint scheduled_posts_has_media check (media_url is not null or media_path is not null) not valid;
    alter table public.scheduled_posts validate constraint scheduled_posts_has_media;
  end if;
end $$;

-- ---------------------------------------------------------------- uploaded files
create table if not exists public.scheduled_media (
  id uuid primary key default gen_random_uuid(),
  clerk_user_id text not null check (clerk_user_id ~ '^[A-Za-z0-9_-]{1,80}$'),
  kind text not null check (kind in ('video', 'image', 'thumbnail')),
  path text not null unique check (char_length(path) <= 200 and path ~ '^[A-Za-z0-9_-]{1,80}/[0-9a-f-]{36}\.[a-z0-9]{2,5}$'),
  content_type text not null,
  size_bytes bigint check (size_bytes is null or size_bytes between 1 and 524288000),
  post_id uuid references public.scheduled_posts (id) on delete set null,
  created_at timestamptz not null default now(),
  attached_at timestamptz,
  released_at timestamptz,
  constraint scheduled_media_owner_prefix check (path like clerk_user_id || '/%')
);
create index if not exists scheduled_media_owner_idx on public.scheduled_media (clerk_user_id) where released_at is null;
create index if not exists scheduled_media_post_idx on public.scheduled_media (post_id) where post_id is not null;
create index if not exists scheduled_media_orphan_idx on public.scheduled_media (created_at) where post_id is null and released_at is null;

alter table public.scheduled_media enable row level security;
revoke all on public.scheduled_media from public, anon, authenticated;
grant select, insert, update, delete on public.scheduled_media to service_role;

-- ---------------------------------------------------------------- register an upload (server picks the path)
create or replace function public.register_scheduled_media(p_user text, p_kind text, p_content_type text, p_size bigint)
returns text language plpgsql security definer set search_path = '' as $$
declare
  ext text;
  max_bytes bigint := case when p_kind = 'thumbnail' then 2097152 else 524288000 end;
  open_count int;
  new_path text;
begin
  if p_user is null or p_user !~ '^[A-Za-z0-9_-]{1,80}$' then raise exception 'owner required' using errcode = '42501'; end if;
  if p_kind not in ('video', 'image', 'thumbnail') then raise exception 'unsupported kind' using errcode = '22023'; end if;
  ext := case lower(coalesce(p_content_type, ''))
    when 'video/mp4' then 'mp4' when 'video/quicktime' then 'mov' when 'video/webm' then 'webm'
    when 'image/jpeg' then 'jpg' when 'image/png' then 'png' when 'image/webp' then 'webp' else null end;
  if ext is null then raise exception 'unsupported file type' using errcode = '22023'; end if;
  if (p_kind = 'video') <> (ext in ('mp4', 'mov', 'webm')) then
    raise exception 'file type does not match kind' using errcode = '22023';
  end if;
  if p_size is null or p_size < 1 or p_size > max_bytes then raise exception 'file size is not allowed' using errcode = '22023'; end if;

  -- abuse / cost cap: files that are not yet swept
  select count(*) into open_count from public.scheduled_media where clerk_user_id = p_user and released_at is null;
  if open_count >= 300 then raise exception 'media_limit' using errcode = 'P0001'; end if;
  select count(*) into open_count from public.scheduled_media
   where clerk_user_id = p_user and post_id is null and released_at is null and created_at > now() - interval '24 hours';
  if open_count >= 25 then raise exception 'media_limit' using errcode = 'P0001'; end if;

  new_path := p_user || '/' || gen_random_uuid()::text || '.' || ext;
  insert into public.scheduled_media (clerk_user_id, kind, path, content_type, size_bytes)
  values (p_user, p_kind, new_path, lower(p_content_type), p_size);
  return new_path;
end $$;

-- A file may be attached to a post only by its owner, only once, only if it really was uploaded, and only for the right kind.
create or replace function public.check_scheduled_media(p_user text, p_path text, p_kind text)
returns void language plpgsql security definer set search_path = '' as $$
declare m public.scheduled_media%rowtype;
begin
  select * into m from public.scheduled_media where path = p_path;
  if not found or m.clerk_user_id <> p_user then
    raise exception 'uploaded file not found' using errcode = '22023'; -- same answer for "not yours" and "does not exist"
  end if;
  if m.post_id is not null or m.released_at is not null then raise exception 'uploaded file is already used' using errcode = '22023'; end if;
  if m.kind <> p_kind then raise exception 'uploaded file is the wrong kind' using errcode = '22023'; end if;
  if not exists (select 1 from storage.objects o where o.bucket_id = 'scheduled-media' and o.name = p_path
                  and coalesce((o.metadata ->> 'size')::bigint, 0) > 0) then
    raise exception 'the file was not uploaded' using errcode = '22023';
  end if;
end $$;

create or replace function public.create_scheduled_post(p_user text, p jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  existing_id uuid;
  new_post_id uuid;
  when_at timestamptz;
  pending int;
  t jsonb;
  tz text;
  plats text[];
  created jsonb := '[]'::jsonb;
  tid uuid;
  v_media_path text := nullif(p ->> 'media_path', '');
  v_thumb_path text := nullif(p ->> 'thumbnail_path', '');
  m_type text := coalesce(nullif(p ->> 'media_type', ''), 'video');
begin
  if p_user is null or p_user = '' then raise exception 'owner required' using errcode = '42501'; end if;
  if jsonb_typeof(p -> 'targets') is distinct from 'array' or jsonb_array_length(p -> 'targets') not between 1 and 8 then
    raise exception 'targets must be 1 to 8 destinations' using errcode = '22023';
  end if;

  -- a repeated request (double click, retry, duplicate batch) returns the post that already exists
  if nullif(p ->> 'client_request_id', '') is not null then
    select id into existing_id from public.scheduled_posts
     where clerk_user_id = p_user and client_request_id = p ->> 'client_request_id';
    if existing_id is not null then
      return jsonb_build_object('post_id', existing_id, 'duplicate', true,
        'targets', coalesce((select jsonb_agg(id order by created_at) from public.scheduled_post_targets where post_id = existing_id), '[]'::jsonb));
    end if;
  end if;

  -- Something must be sent: an https link or an uploaded file. An empty request never creates a post.
  if v_media_path is null and coalesce(p ->> 'media_url', '') !~ '^https://' then
    raise exception 'media is required' using errcode = '22023';
  end if;
  if v_media_path is not null then
    perform public.check_scheduled_media(p_user, v_media_path, case when m_type = 'image' then 'image' else 'video' end);
  end if;
  if v_thumb_path is not null then
    perform public.check_scheduled_media(p_user, v_thumb_path, 'thumbnail');
  end if;

  if not exists (select 1 from public.social_schedule_keys where clerk_user_id = p_user and revoked_at is null) then
    raise exception 'authorization_required' using errcode = 'P0001';
  end if;

  when_at := (p ->> 'scheduled_for')::timestamptz;
  if when_at is null or when_at < now() + interval '55 seconds' then raise exception 'scheduled_for must be at least a minute ahead' using errcode = '22023'; end if;
  if when_at > now() + interval '91 days' then raise exception 'scheduled_for must be within 90 days' using errcode = '22023'; end if;

  select count(*) into pending from public.scheduled_post_targets
   where clerk_user_id = p_user and status in ('scheduled', 'retry_scheduled', 'processing', 'submitted');
  if pending + jsonb_array_length(p -> 'targets') > 100 then raise exception 'pending_limit' using errcode = 'P0001'; end if;

  tz := nullif(p ->> 'time_zone', '');
  select array_agg(distinct (x ->> 'platform')) into plats from jsonb_array_elements(p -> 'targets') x;

  insert into public.scheduled_posts (
    clerk_user_id, media_url, media_type, studio, platforms, caption, hashtags, scheduled_for, status,
    auto_publish, scheduler, time_zone, title, description, thumbnail_url, client_request_id, media_path, thumbnail_path)
  values (
    p_user, case when v_media_path is null then p ->> 'media_url' else nullif(p ->> 'media_url', '') end, coalesce(nullif(p ->> 'media_type', ''), 'video'), coalesce(p ->> 'studio', ''),
    plats, coalesce(p ->> 'caption', ''),
    coalesce((select array_agg(h) from jsonb_array_elements_text(coalesce(p -> 'hashtags', '[]'::jsonb)) h), '{}'),
    when_at, 'scheduled', false, 'supabase', tz, p ->> 'title', p ->> 'description',
    nullif(p ->> 'thumbnail_url', ''), nullif(p ->> 'client_request_id', ''), v_media_path, v_thumb_path)
  returning id into new_post_id;

  -- the uploaded files now belong to this post (they are kept until it is done, then swept)
  update public.scheduled_media
     set post_id = new_post_id, attached_at = now(),
         size_bytes = coalesce((select (o.metadata ->> 'size')::bigint from storage.objects o
                                 where o.bucket_id = 'scheduled-media' and o.name = scheduled_media.path), size_bytes)
   where clerk_user_id = p_user and path in (coalesce(v_media_path, ''), coalesce(v_thumb_path, ''));

  for t in select * from jsonb_array_elements(p -> 'targets') loop
    insert into public.scheduled_post_targets (post_id, clerk_user_id, platform, account_id, payload, run_at, next_attempt_at)
    values (new_post_id, p_user, t ->> 'platform', (t ->> 'account_id')::bigint, coalesce(t -> 'payload', '{}'::jsonb), when_at, when_at)
    returning id into tid;
    created := created || to_jsonb(tid);
  end loop;

  return jsonb_build_object('post_id', new_post_id, 'duplicate', false, 'targets', created);
end $$;

-- ---------------------------------------------------------------- sweeping
-- Returns the files that may be deleted from storage and marks them released. The worker deletes the objects, then calls
-- forget_scheduled_media. A file whose deletion failed is offered again an hour later.
create or replace function public.claim_scheduled_media_to_sweep(p_limit integer default 50)
returns table (id uuid, path text) language plpgsql security definer set search_path = '' as $$
begin
  return query
  with eligible as (
    select m.id from public.scheduled_media m
     where m.released_at is null
       and (
         (m.post_id is null and m.created_at < now() - interval '24 hours')
         or (m.post_id is not null
             and not exists (select 1 from public.scheduled_post_targets t
                              where t.post_id = m.post_id and t.status not in ('published', 'failed', 'cancelled', 'outcome_unknown'))
             and (select max(coalesce(t.published_at, t.cancelled_at, t.updated_at)) from public.scheduled_post_targets t where t.post_id = m.post_id)
                 < now() - case when not exists (select 1 from public.scheduled_post_targets t where t.post_id = m.post_id and t.status <> 'cancelled')
                                then interval '1 day' else interval '14 days' end)
         or (m.post_id is not null and not exists (select 1 from public.scheduled_posts p where p.id = m.post_id))
       )
     order by m.created_at
     limit greatest(1, least(coalesce(p_limit, 50), 200))
     for update of m skip locked
  ), marked as (
    update public.scheduled_media m set released_at = now() from eligible e where m.id = e.id returning m.id, m.path
  )
  select marked.id, marked.path from marked;
  -- files whose earlier deletion did not finish
  return query
  select m.id, m.path from public.scheduled_media m
   where m.released_at is not null and m.released_at < now() - interval '1 hour'
   order by m.released_at limit 50;
end $$;

create or replace function public.forget_scheduled_media(p_ids uuid[])
returns integer language plpgsql security definer set search_path = '' as $$
declare n integer;
begin
  delete from public.scheduled_media where id = any (p_ids) and released_at is not null;
  get diagnostics n = row_count;
  return n;
end $$;

-- Is there anything for the worker to sweep? (cheap check used by the cron wake-up)
create or replace function public.scheduled_media_sweep_due()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.scheduled_media where released_at is not null and released_at < now() - interval '1 hour')
      or exists (select 1 from public.scheduled_media where post_id is null and released_at is null and created_at < now() - interval '24 hours')
      or exists (
        select 1 from public.scheduled_media m
         where m.released_at is null and m.post_id is not null
           and not exists (select 1 from public.scheduled_post_targets t
                            where t.post_id = m.post_id and t.status not in ('published', 'failed', 'cancelled', 'outcome_unknown'))
           and (select max(coalesce(t.published_at, t.cancelled_at, t.updated_at)) from public.scheduled_post_targets t where t.post_id = m.post_id)
               < now() - interval '1 day');
$$;

-- The cron wake-up also covers sweeping, so files are cleaned up even when no post is due.
create or replace function public.run_social_schedule_worker()
returns void language plpgsql security definer set search_path = '' as $$
declare cron_secret text; worker_url text;
begin
  select decrypted_secret into cron_secret from vault.decrypted_secrets where name = 'social_schedule_cron_secret';
  if cron_secret is null then return; end if;
  if exists (select 1 from public.scheduler_settings where id = 1 and paused) then return; end if;
  if not exists (
    select 1 from public.scheduled_post_targets
     where (status in ('scheduled', 'retry_scheduled') and next_attempt_at <= now())
        or (status in ('processing', 'submitted') and coalesce(locked_until, now()) <= now())
  ) and not exists (select 1 from public.social_schedule_keys where revoked_at is not null)
    and not public.scheduled_media_sweep_due() then
    return;
  end if;
  select decrypted_secret into worker_url from vault.decrypted_secrets where name = 'social_schedule_worker_url';
  perform net.http_post(
    url := coalesce(worker_url, 'https://bzxohkrxcwodllketcpz.supabase.co/functions/v1/social-schedule-worker'),
    body := '{}'::jsonb,
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-secret', cron_secret));
exception when others then
  return;
end $$;

-- ---------------------------------------------------------------- privileges: service role only
revoke all on function public.register_scheduled_media(text, text, text, bigint) from public, anon, authenticated;
revoke all on function public.check_scheduled_media(text, text, text) from public, anon, authenticated;
revoke all on function public.create_scheduled_post(text, jsonb) from public, anon, authenticated;
revoke all on function public.claim_scheduled_media_to_sweep(integer) from public, anon, authenticated;
revoke all on function public.forget_scheduled_media(uuid[]) from public, anon, authenticated;
revoke all on function public.scheduled_media_sweep_due() from public, anon, authenticated;
revoke all on function public.run_social_schedule_worker() from public, anon, authenticated;
grant execute on function public.register_scheduled_media(text, text, text, bigint) to service_role;
grant execute on function public.check_scheduled_media(text, text, text) to service_role;
grant execute on function public.create_scheduled_post(text, jsonb) to service_role;
grant execute on function public.claim_scheduled_media_to_sweep(integer) to service_role;
grant execute on function public.forget_scheduled_media(uuid[]) to service_role;
grant execute on function public.scheduled_media_sweep_due() to service_role;
