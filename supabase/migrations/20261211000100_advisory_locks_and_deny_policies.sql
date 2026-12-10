-- Follow-up to 20261210000100, 20261210000200, 20261210000300 and 20261211000000 (review findings).
--
-- 1. Per-user advisory locks. The saved-business cap (200), the campaign limits (3 campaigns / 500 unfinished
--    businesses) and the approvals cap (600) are checked with count-then-insert, so two calls at once could both pass
--    the check. Two devices saving the same new host in one batch could also abort the whole batch. Each function now
--    takes a transaction-scoped advisory lock per user first; the loser of the race then sees the winner's rows and
--    takes the normal revision-mismatch / limit path. Function bodies are otherwise unchanged.
--    (personalization_bulk_claim_items already takes a global advisory lock, so it is not touched.)
-- 2. Explicit deny policies on the two service-only tables, so "no policy" is a stated decision, not an accident.
--
-- Idempotent: create or replace keeps the existing grants; policies are dropped and recreated.

create or replace function public.personalization_business_profiles_upsert(
  p_clerk_user_id text, p_client_id text, p_host text,
  p_client jsonb, p_saved_profile jsonb default null,
  p_schema_version integer default 1, p_client_updated_at timestamptz default now()
)
returns public.personalization_business_profiles
language plpgsql security definer set search_path = public, pg_temp
as $$
declare v_row public.personalization_business_profiles; v_count integer;
begin
  if p_clerk_user_id is null or p_clerk_user_id = '' then
    raise exception 'personalization_business_profiles_upsert: clerk_user_id is required' using errcode = '28000';
  end if;
  perform set_config('app.clerk_user_id', p_clerk_user_id, true);
  -- One writer per user at a time: the count-then-insert below is not safe against two concurrent calls.
  perform pg_advisory_xact_lock(hashtext('biz_profiles:' || p_clerk_user_id));
  -- A JSON null (what a client sends for "no profile yet") is stored as no profile, not as the value 'null'.
  if p_saved_profile = 'null'::jsonb then p_saved_profile := null; end if;
  -- Only a NEW client id counts against the cap.
  if not exists (select 1 from public.personalization_business_profiles
                 where clerk_user_id = p_clerk_user_id and client_id = p_client_id) then
    select count(*) into v_count from public.personalization_business_profiles where clerk_user_id = p_clerk_user_id;
    if v_count >= 200 then
      raise exception 'personalization_business_profiles_upsert: limit of 200 saved businesses reached' using errcode = '54000';
    end if;
  end if;
  insert into public.personalization_business_profiles as b
    (clerk_user_id, client_id, host, client, saved_profile, schema_version, client_updated_at)
  values (p_clerk_user_id, p_client_id, coalesce(p_host, ''), p_client, p_saved_profile,
          coalesce(p_schema_version, 1), coalesce(p_client_updated_at, now()))
  on conflict (clerk_user_id, client_id) do update
    set host = excluded.host, client = excluded.client, saved_profile = excluded.saved_profile,
        schema_version = excluded.schema_version, client_updated_at = excluded.client_updated_at, updated_at = now()
    where b.client_updated_at <= excluded.client_updated_at;
  select * into v_row from public.personalization_business_profiles
    where clerk_user_id = p_clerk_user_id and client_id = p_client_id;
  return v_row;
end;
$$;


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
  -- One writer per user at a time: the count-then-insert below is not safe against two concurrent calls.
  perform pg_advisory_xact_lock(hashtext('bulk_campaign_create:' || p_clerk_user_id));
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


create or replace function public.personalization_bulk_approvals_put_many(p_clerk_user_id text, p_items jsonb)
returns jsonb
language plpgsql security definer set search_path = public, pg_temp
as $$
declare
  v_item jsonb; v_host text; v_expected integer; v_cur public.personalization_bulk_approvals; v_row public.personalization_bulk_approvals;
  v_out jsonb := '[]'::jsonb; v_count integer; v_approved boolean; v_approved_at timestamptz;
begin
  if p_clerk_user_id is null or p_clerk_user_id = '' then
    raise exception 'personalization_bulk_approvals_put_many: clerk_user_id is required' using errcode = '28000';
  end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 or jsonb_array_length(p_items) > 100 then
    raise exception 'personalization_bulk_approvals_put_many: items must be an array of 1 to 100' using errcode = '22023';
  end if;
  perform set_config('app.clerk_user_id', p_clerk_user_id, true);
  -- One writer per user at a time: the count-then-insert below is not safe against two concurrent calls.
  perform pg_advisory_xact_lock(hashtext('bulk_approvals:' || p_clerk_user_id));

  for v_item in select * from jsonb_array_elements(p_items) loop
    v_host := lower(btrim(coalesce(v_item->>'host', '')));
    if v_host = '' or char_length(v_host) > 253 then
      raise exception 'personalization_bulk_approvals_put_many: host is required' using errcode = '22023';
    end if;
    v_expected := coalesce((v_item->>'expectedRevision')::integer, 0);
    v_approved := coalesce((v_item->>'approved')::boolean, false);
    v_approved_at := case when v_approved then coalesce((v_item->>'approvedAt')::timestamptz, now()) else null end;

    -- Lock the row so two devices saving at once are decided one after the other, never both "winning".
    select * into v_cur from public.personalization_bulk_approvals
      where clerk_user_id = p_clerk_user_id and host = v_host for update;

    if not found then
      if v_expected <> 0 then
        -- The caller thought it existed; it was deleted elsewhere. Do not resurrect it silently.
        v_out := v_out || jsonb_build_object('host', v_host, 'result', 'conflict', 'row', null);
        continue;
      end if;
      select count(*) into v_count from public.personalization_bulk_approvals where clerk_user_id = p_clerk_user_id;
      if v_count >= 600 then
        raise exception 'personalization_bulk_approvals_put_many: limit of 600 businesses reached' using errcode = '54000';
      end if;
      insert into public.personalization_bulk_approvals
        (clerk_user_id, host, campaign_id, source_video, review, plan, approved, approved_at, revision)
      values (p_clerk_user_id, v_host, coalesce(v_item->>'campaignId', ''),
              nullif(v_item->'sourceVideo', 'null'::jsonb), coalesce(nullif(v_item->'review', 'null'::jsonb), '{}'::jsonb),
              nullif(v_item->'plan', 'null'::jsonb), v_approved, v_approved_at, 1)
      returning * into v_row;
      v_out := v_out || jsonb_build_object('host', v_host, 'result', 'ok', 'row', to_jsonb(v_row));
    elsif v_cur.revision <> v_expected then
      v_out := v_out || jsonb_build_object('host', v_host, 'result', 'conflict', 'row', to_jsonb(v_cur));
    else
      update public.personalization_bulk_approvals
        set campaign_id = coalesce(v_item->>'campaignId', campaign_id),
            source_video = nullif(v_item->'sourceVideo', 'null'::jsonb),
            review = coalesce(nullif(v_item->'review', 'null'::jsonb), '{}'::jsonb),
            plan = nullif(v_item->'plan', 'null'::jsonb),
            approved = v_approved, approved_at = v_approved_at,
            revision = v_cur.revision + 1, updated_at = now()
        where id = v_cur.id
        returning * into v_row;
      v_out := v_out || jsonb_build_object('host', v_host, 'result', 'ok', 'row', to_jsonb(v_row));
    end if;
  end loop;
  return v_out;
end;
$$;

-- Service-only tables: the service role bypasses row security; nobody else may read or write.
drop policy if exists scrapling_crawl_checkpoints_deny_all on public.scrapling_crawl_checkpoints;
create policy scrapling_crawl_checkpoints_deny_all on public.scrapling_crawl_checkpoints for all using (false) with check (false);
drop policy if exists scrapling_adaptive_elements_deny_all on public.scrapling_adaptive_elements;
create policy scrapling_adaptive_elements_deny_all on public.scrapling_adaptive_elements for all using (false) with check (false);
