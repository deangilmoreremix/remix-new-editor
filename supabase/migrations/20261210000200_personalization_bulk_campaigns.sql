-- Bulk personalization campaigns (feature 25): a server-side queue so 30 / 100 / 250 / 500 businesses can be prepared
-- without the browser staying open. Each business is read once by the Beam discovery worker and saved as a reusable
-- profile (personalization_business_profiles, 20261210000100). It only gathers information: no video is made and no
-- AI credit is used.
--
-- NOT APPLIED. Drafted for owner approval. Requires 20261210000100 first.
--
-- The sizes are limits, not measured speeds. Throughput is set by the worker's concurrency cap (3 by default) and is
-- not benchmarked.
--
-- Ownership, RLS and RPC style match finder_saved_searches: Clerk user id as text, RLS on the app.clerk_user_id GUC,
-- SECURITY DEFINER RPCs, execute granted to service_role only. The drainer (a scheduled Netlify function) uses the
-- service role and the claim / finish RPCs below; it never reads another user's data except to run their items.
--
-- Limits: tiers 30 / 100 / 250 / 500; a user may have 3 unfinished campaigns and 500 unfinished items at once.
--
-- Rollback (drops data):
--   drop function if exists public.personalization_bulk_campaign_create(text, integer, text, jsonb),
--     public.personalization_bulk_campaign_list(text), public.personalization_bulk_campaign_status(text, uuid),
--     public.personalization_bulk_campaign_cancel(text, uuid), public.personalization_bulk_claim_items(integer, integer),
--     public.personalization_bulk_item_set_job(uuid, text), public.personalization_bulk_item_finish(uuid, text, text, integer, integer),
--     public.personalization_bulk_item_requeue(uuid, text), public.personalization_bulk_running_items(integer);
--   drop table if exists public.personalization_bulk_campaign_items, public.personalization_bulk_campaigns;

create table if not exists public.personalization_bulk_campaigns (
  id            uuid primary key default gen_random_uuid(),
  clerk_user_id text not null,
  size_tier     integer not null check (size_tier in (30, 100, 250, 500)),
  depth         text not null check (depth in ('deep', 'complete_profile')),
  cancelled_at  timestamptz,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
comment on table public.personalization_bulk_campaigns is
  'A signed-in user''s bulk discovery campaign. The tier is the most businesses it may hold, not a promise of speed.';
create index if not exists personalization_bulk_campaigns_owner_idx
  on public.personalization_bulk_campaigns (clerk_user_id, created_at desc);

create table if not exists public.personalization_bulk_campaign_items (
  id            uuid primary key default gen_random_uuid(),
  campaign_id   uuid not null references public.personalization_bulk_campaigns (id) on delete cascade,
  clerk_user_id text not null,
  position      integer not null,
  name          text not null check (char_length(name) between 1 and 200),
  website       text not null check (char_length(website) between 1 and 500),
  host          text not null check (char_length(host) between 1 and 253),
  category      text check (category is null or char_length(category) <= 120),
  location      text check (location is null or char_length(location) <= 200),
  phone         text check (phone is null or char_length(phone) <= 60),
  depth         text not null check (depth in ('deep', 'complete_profile')),
  status        text not null default 'queued' check (status in ('queued', 'running', 'done', 'failed', 'cancelled', 'cached')),
  job_id        text,
  attempts      integer not null default 0,
  error         text check (error is null or char_length(error) <= 300),
  pages         integer,
  asset_count   integer,
  claimed_at    timestamptz,
  finished_at   timestamptz,
  created_at    timestamptz not null default now(),
  -- The same website twice in one campaign would crawl it twice.
  constraint personalization_bulk_items_campaign_host_key unique (campaign_id, host)
);
create index if not exists personalization_bulk_items_status_idx
  on public.personalization_bulk_campaign_items (status, claimed_at);
create index if not exists personalization_bulk_items_campaign_idx
  on public.personalization_bulk_campaign_items (campaign_id, position);
create index if not exists personalization_bulk_items_owner_idx
  on public.personalization_bulk_campaign_items (clerk_user_id, status);

alter table public.personalization_bulk_campaigns enable row level security;
alter table public.personalization_bulk_campaign_items enable row level security;
drop policy if exists "personalization_bulk_campaigns_select_own" on public.personalization_bulk_campaigns;
create policy "personalization_bulk_campaigns_select_own" on public.personalization_bulk_campaigns for select
  using (clerk_user_id = nullif(current_setting('app.clerk_user_id', true), ''));
drop policy if exists "personalization_bulk_items_select_own" on public.personalization_bulk_campaign_items;
create policy "personalization_bulk_items_select_own" on public.personalization_bulk_campaign_items for select
  using (clerk_user_id = nullif(current_setting('app.clerk_user_id', true), ''));
-- No insert / update / delete policy: writes happen only through the RPCs below.

-- ---------------------------------------------------------------- user-facing RPCs
-- p_items: [{ "name", "website", "host", "category"?, "location"?, "phone"? }, ...]; the route has already
-- normalised hosts and removed duplicates, the unique constraint is the backstop.
create or replace function public.personalization_bulk_campaign_create(
  p_clerk_user_id text, p_tier integer, p_depth text, p_items jsonb
)
returns uuid
language plpgsql security definer set search_path = public, pg_temp
as $$
declare v_id uuid; v_active integer; v_open integer; v_count integer;
begin
  if p_clerk_user_id is null or p_clerk_user_id = '' then
    raise exception 'personalization_bulk_campaign_create: clerk_user_id is required' using errcode = '28000';
  end if;
  perform set_config('app.clerk_user_id', p_clerk_user_id, true);
  if p_depth not in ('deep', 'complete_profile') then
    raise exception 'personalization_bulk_campaign_create: unsupported depth' using errcode = '22023';
  end if;
  if p_tier not in (30, 100, 250, 500) then
    raise exception 'personalization_bulk_campaign_create: unsupported tier' using errcode = '22023';
  end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array' then
    raise exception 'personalization_bulk_campaign_create: items must be an array' using errcode = '22023';
  end if;
  v_count := jsonb_array_length(p_items);
  if v_count < 1 or v_count > p_tier then
    raise exception 'personalization_bulk_campaign_create: items must be between 1 and the tier size' using errcode = '22023';
  end if;
  -- At most 3 campaigns that still have unfinished items, and 500 unfinished items in total.
  select count(distinct campaign_id) into v_active from public.personalization_bulk_campaign_items
    where clerk_user_id = p_clerk_user_id and status in ('queued', 'running');
  select count(*) into v_open from public.personalization_bulk_campaign_items
    where clerk_user_id = p_clerk_user_id and status in ('queued', 'running');
  if v_active >= 3 or v_open + v_count > 500 then
    raise exception 'personalization_bulk_campaign_create: too many unfinished campaigns or businesses' using errcode = '54000';
  end if;
  insert into public.personalization_bulk_campaigns (clerk_user_id, size_tier, depth)
    values (p_clerk_user_id, p_tier, p_depth) returning id into v_id;
  insert into public.personalization_bulk_campaign_items
    (campaign_id, clerk_user_id, depth, position, name, website, host, category, location, phone)
  select v_id, p_clerk_user_id, p_depth, (t.ord - 1)::integer, t.item ->> 'name', t.item ->> 'website', lower(t.item ->> 'host'),
         nullif(t.item ->> 'category', ''), nullif(t.item ->> 'location', ''), nullif(t.item ->> 'phone', '')
    from jsonb_array_elements(p_items) with ordinality as t(item, ord)
  on conflict (campaign_id, host) do nothing;
  return v_id;
end;
$$;

-- One JSON document: campaign, counts and every item, so the browser polls with a single call.
create or replace function public.personalization_bulk_campaign_status(p_clerk_user_id text, p_campaign_id uuid)
returns jsonb
language plpgsql security definer set search_path = public, pg_temp
as $$
declare v_campaign public.personalization_bulk_campaigns; v_items jsonb; v_counts jsonb;
begin
  if p_clerk_user_id is null or p_clerk_user_id = '' then
    raise exception 'personalization_bulk_campaign_status: clerk_user_id is required' using errcode = '28000';
  end if;
  perform set_config('app.clerk_user_id', p_clerk_user_id, true);
  select * into v_campaign from public.personalization_bulk_campaigns
    where id = p_campaign_id and clerk_user_id = p_clerk_user_id;
  if not found then return null; end if;
  select coalesce(jsonb_agg(jsonb_build_object(
      'id', i.id, 'name', i.name, 'website', i.website, 'host', i.host, 'status', i.status,
      'error', i.error, 'pages', i.pages, 'assetCount', i.asset_count) order by i.position), '[]'::jsonb)
    into v_items from public.personalization_bulk_campaign_items i where i.campaign_id = p_campaign_id;
  select coalesce(jsonb_object_agg(status, n), '{}'::jsonb) into v_counts from (
    select status, count(*) as n from public.personalization_bulk_campaign_items
      where campaign_id = p_campaign_id group by status) c;
  return jsonb_build_object(
    'id', v_campaign.id, 'tier', v_campaign.size_tier, 'depth', v_campaign.depth,
    'cancelled', v_campaign.cancelled_at is not null, 'createdAt', v_campaign.created_at,
    'counts', v_counts, 'items', v_items);
end;
$$;

create or replace function public.personalization_bulk_campaign_list(p_clerk_user_id text)
returns jsonb
language plpgsql security definer set search_path = public, pg_temp
as $$
begin
  if p_clerk_user_id is null or p_clerk_user_id = '' then
    raise exception 'personalization_bulk_campaign_list: clerk_user_id is required' using errcode = '28000';
  end if;
  perform set_config('app.clerk_user_id', p_clerk_user_id, true);
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', c.id, 'tier', c.size_tier, 'depth', c.depth, 'cancelled', c.cancelled_at is not null, 'createdAt', c.created_at,
      'counts', (select coalesce(jsonb_object_agg(status, n), '{}'::jsonb) from (
          select status, count(*) as n from public.personalization_bulk_campaign_items i where i.campaign_id = c.id group by status) s)
    ) order by c.created_at desc)
    from (select * from public.personalization_bulk_campaigns where clerk_user_id = p_clerk_user_id
          order by created_at desc limit 10) c
  ), '[]'::jsonb);
end;
$$;

-- Cancels what has not finished. Returns the Beam job ids of the items that were running so the route can stop them.
create or replace function public.personalization_bulk_campaign_cancel(p_clerk_user_id text, p_campaign_id uuid)
returns jsonb
language plpgsql security definer set search_path = public, pg_temp
as $$
declare v_jobs jsonb;
begin
  if p_clerk_user_id is null or p_clerk_user_id = '' then
    raise exception 'personalization_bulk_campaign_cancel: clerk_user_id is required' using errcode = '28000';
  end if;
  perform set_config('app.clerk_user_id', p_clerk_user_id, true);
  if not exists (select 1 from public.personalization_bulk_campaigns where id = p_campaign_id and clerk_user_id = p_clerk_user_id) then
    return null;
  end if;
  select coalesce(jsonb_agg(job_id), '[]'::jsonb) into v_jobs from public.personalization_bulk_campaign_items
    where campaign_id = p_campaign_id and status = 'running' and job_id is not null;
  update public.personalization_bulk_campaign_items
    set status = 'cancelled', finished_at = now(), error = null
    where campaign_id = p_campaign_id and status in ('queued', 'running');
  update public.personalization_bulk_campaigns set cancelled_at = now(), updated_at = now() where id = p_campaign_id;
  return jsonb_build_object('jobIds', v_jobs);
end;
$$;

-- ---------------------------------------------------------------- drainer RPCs (service role)
-- Claims up to p_limit queued items, never letting more than p_max_running items run at once across ALL users:
-- the discovery worker is shared, so the cap protects it (and everyone's own single-business runs).
create or replace function public.personalization_bulk_claim_items(p_limit integer, p_max_running integer)
returns setof public.personalization_bulk_campaign_items
language plpgsql security definer set search_path = public, pg_temp
as $$
declare v_running integer; v_room integer;
begin
  -- One drainer at a time decides, so two overlapping ticks cannot both see free slots.
  perform pg_advisory_xact_lock(hashtext('personalization_bulk_claim'));
  select count(*) into v_running from public.personalization_bulk_campaign_items where status = 'running';
  v_room := least(coalesce(p_limit, 1), greatest(0, coalesce(p_max_running, 3) - v_running));
  if v_room <= 0 then return; end if;
  return query
    update public.personalization_bulk_campaign_items i
       set status = 'running', claimed_at = now(), attempts = i.attempts + 1, error = null
     where i.id in (
       select q.id from public.personalization_bulk_campaign_items q
         join public.personalization_bulk_campaigns c on c.id = q.campaign_id and c.cancelled_at is null
        where q.status = 'queued'
        order by q.created_at, q.position
        limit v_room
        for update of q skip locked)
    returning i.*;
end;
$$;

create or replace function public.personalization_bulk_running_items(p_limit integer)
returns setof public.personalization_bulk_campaign_items
language sql security definer set search_path = public, pg_temp
as $$
  select * from public.personalization_bulk_campaign_items
   where status = 'running' order by claimed_at limit coalesce(p_limit, 20);
$$;

create or replace function public.personalization_bulk_item_set_job(p_item_id uuid, p_job_id text)
returns void
language sql security definer set search_path = public, pg_temp
as $$
  update public.personalization_bulk_campaign_items set job_id = p_job_id
   where id = p_item_id and status = 'running';
$$;

-- Only a running item can be finished: a cancel that landed meanwhile is never overwritten.
create or replace function public.personalization_bulk_item_finish(
  p_item_id uuid, p_status text, p_error text, p_pages integer, p_asset_count integer
)
returns boolean
language plpgsql security definer set search_path = public, pg_temp
as $$
declare v_n integer;
begin
  if p_status not in ('done', 'failed', 'cached') then
    raise exception 'personalization_bulk_item_finish: bad status' using errcode = '22023';
  end if;
  update public.personalization_bulk_campaign_items
     set status = p_status, error = left(p_error, 300), pages = p_pages, asset_count = p_asset_count, finished_at = now()
   where id = p_item_id and status = 'running';
  get diagnostics v_n = row_count;
  return v_n > 0;
end;
$$;

-- Puts a running item back in the queue for one more try (transient failure or a worker restart).
create or replace function public.personalization_bulk_item_requeue(p_item_id uuid, p_error text)
returns void
language sql security definer set search_path = public, pg_temp
as $$
  update public.personalization_bulk_campaign_items
     set status = 'queued', job_id = null, claimed_at = null, error = left(p_error, 300)
   where id = p_item_id and status = 'running';
$$;

do $$
declare f text;
begin
  foreach f in array array[
    'personalization_bulk_campaign_create(text, integer, text, jsonb)',
    'personalization_bulk_campaign_status(text, uuid)',
    'personalization_bulk_campaign_list(text)',
    'personalization_bulk_campaign_cancel(text, uuid)',
    'personalization_bulk_claim_items(integer, integer)',
    'personalization_bulk_running_items(integer)',
    'personalization_bulk_item_set_job(uuid, text)',
    'personalization_bulk_item_finish(uuid, text, text, integer, integer)',
    'personalization_bulk_item_requeue(uuid, text)'
  ] loop
    execute format('revoke all on function public.%s from public, anon, authenticated', f);
    execute format('grant execute on function public.%s to service_role', f);
  end loop;
end $$;
