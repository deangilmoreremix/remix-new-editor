-- Bulk personalization approvals, server side: what a person decided for each business in a bulk run (the photos they
-- swapped, the plan they approved) so it follows them across devices and tabs instead of living in one browser.
--
-- NOT APPLIED. Drafted for owner approval; apply it with the Supabase tool or the CLI, then deploy the route.
--
-- Same ownership model as personalization_business_profiles (20261210000100): Clerk user id as text, RLS keyed on the
-- app.clerk_user_id GUC (fail-closed for direct browser access), and SECURITY DEFINER RPCs that set the GUC in the
-- same transaction, with execute granted to service_role only. Nothing is shared between users.
--
-- Unlike the saved-profile table this one is REVISION-AWARE, not last-write-wins: a write carries the revision the
-- caller last saw, and a write against an older revision is refused with the current row, so a stale tab or device can
-- never silently replace an approval made elsewhere. Each accepted write bumps the revision by one.
--
-- One row per (user, business host): the client already keys its review store by host, and an approval is about that
-- business plan, not about a campaign run. campaign_id records the run that last touched it. A campaign-wide approval
-- is one batched call (put_many) that checks every business's revision on its own, so one conflict does not block the rest.
-- Per-user cap: 600 businesses (the client store's own cap). Per-row size caps keep a bad client from filling the table.
--
-- Rollback (drops data):
--   drop function if exists public.personalization_bulk_approvals_list(text),
--     public.personalization_bulk_approvals_put_many(text, jsonb),
--     public.personalization_bulk_approvals_delete(text, text, integer);
--   drop table if exists public.personalization_bulk_approvals;

create table if not exists public.personalization_bulk_approvals (
  id             uuid primary key default gen_random_uuid(),
  clerk_user_id  text not null,
  -- Website host of the business, lowercase without www. The same key the browser store uses.
  host           text not null check (char_length(host) between 1 and 253),
  -- The bulk run that last touched this approval (the server campaign id, or empty for a browser-only run).
  campaign_id    text not null default '' check (char_length(campaign_id) <= 80),
  -- The source video the plan was made for: { id, title, roles }. Lets another device tell whether it still applies.
  source_video   jsonb check (source_video is null or (jsonb_typeof(source_video) = 'object' and octet_length(source_video::text) <= 4000)),
  -- The person's own decisions: { approvedSig, approvedAt, overrides } (the BusinessReview the client keeps).
  review         jsonb not null default '{}'::jsonb check (jsonb_typeof(review) = 'object' and octet_length(review::text) <= 40000),
  -- A snapshot of what was approved (assignments, logo, colors, font, headline, CTA, speech variables), so an approval
  -- can be read back and compared without re-running discovery. Stored as sent, size-capped.
  plan           jsonb check (plan is null or (jsonb_typeof(plan) = 'object' and octet_length(plan::text) <= 60000)),
  approved       boolean not null default false,
  approved_at    timestamptz,
  -- Bumped by one on every accepted write; the caller must send the revision it last saw (0 for a new row).
  revision       integer not null default 1 check (revision >= 1),
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  constraint personalization_bulk_approvals_owner_host_key unique (clerk_user_id, host)
);
comment on table public.personalization_bulk_approvals is
  'A signed-in user''s approvals and photo choices for each business in a bulk personalization run. Revision-checked writes; max 600 rows per user, enforced in put_many.';
create index if not exists personalization_bulk_approvals_owner_idx
  on public.personalization_bulk_approvals (clerk_user_id, updated_at desc);

alter table public.personalization_bulk_approvals enable row level security;
drop policy if exists "personalization_bulk_approvals_select_own" on public.personalization_bulk_approvals;
create policy "personalization_bulk_approvals_select_own" on public.personalization_bulk_approvals for select
  using (clerk_user_id = nullif(current_setting('app.clerk_user_id', true), ''));
drop policy if exists "personalization_bulk_approvals_insert_own" on public.personalization_bulk_approvals;
create policy "personalization_bulk_approvals_insert_own" on public.personalization_bulk_approvals for insert
  with check (clerk_user_id = nullif(current_setting('app.clerk_user_id', true), ''));
drop policy if exists "personalization_bulk_approvals_update_own" on public.personalization_bulk_approvals;
create policy "personalization_bulk_approvals_update_own" on public.personalization_bulk_approvals for update
  using (clerk_user_id = nullif(current_setting('app.clerk_user_id', true), ''))
  with check (clerk_user_id = nullif(current_setting('app.clerk_user_id', true), ''));
drop policy if exists "personalization_bulk_approvals_delete_own" on public.personalization_bulk_approvals;
create policy "personalization_bulk_approvals_delete_own" on public.personalization_bulk_approvals for delete
  using (clerk_user_id = nullif(current_setting('app.clerk_user_id', true), ''));

-- ---------------------------------------------------------------- RPCs
create or replace function public.personalization_bulk_approvals_list(p_clerk_user_id text)
returns setof public.personalization_bulk_approvals
language plpgsql security definer set search_path = public, pg_temp
as $$
begin
  if p_clerk_user_id is null or p_clerk_user_id = '' then
    raise exception 'personalization_bulk_approvals_list: clerk_user_id is required' using errcode = '28000';
  end if;
  perform set_config('app.clerk_user_id', p_clerk_user_id, true);
  return query select * from public.personalization_bulk_approvals
    where clerk_user_id = p_clerk_user_id order by updated_at desc limit 600;
end;
$$;

-- Saves several businesses' approvals in one call (a campaign-wide approval is one call, which also keeps it under the
-- route's write rate limit). Each item is checked on its own:
--   { host, campaignId, sourceVideo, review, plan, approved, approvedAt, expectedRevision }
-- expectedRevision 0 means "I have never seen this row": that wins only if the row does not exist. Any other value must
-- equal the stored revision. A mismatch is NOT written; it comes back as a conflict carrying the current row so the
-- caller can show it and let the person choose. Result: jsonb array of
--   { host, result: 'ok' | 'conflict', row: <the stored row, or null when it was deleted elsewhere> }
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

-- Removes one business's stored approval. Revision-checked like a write, so a stale tab cannot delete a newer approval.
-- Returns 'ok', 'conflict' (revision differs) or 'missing' (nothing stored).
create or replace function public.personalization_bulk_approvals_delete(p_clerk_user_id text, p_host text, p_expected_revision integer)
returns text
language plpgsql security definer set search_path = public, pg_temp
as $$
declare v_cur public.personalization_bulk_approvals;
begin
  if p_clerk_user_id is null or p_clerk_user_id = '' then
    raise exception 'personalization_bulk_approvals_delete: clerk_user_id is required' using errcode = '28000';
  end if;
  perform set_config('app.clerk_user_id', p_clerk_user_id, true);
  select * into v_cur from public.personalization_bulk_approvals
    where clerk_user_id = p_clerk_user_id and host = lower(btrim(coalesce(p_host, ''))) for update;
  if not found then return 'missing'; end if;
  if v_cur.revision <> coalesce(p_expected_revision, 0) then return 'conflict'; end if;
  delete from public.personalization_bulk_approvals where id = v_cur.id;
  return 'ok';
end;
$$;

revoke all on function public.personalization_bulk_approvals_list(text) from public, anon, authenticated;
revoke all on function public.personalization_bulk_approvals_put_many(text, jsonb) from public, anon, authenticated;
revoke all on function public.personalization_bulk_approvals_delete(text, text, integer) from public, anon, authenticated;
grant execute on function public.personalization_bulk_approvals_list(text) to service_role;
grant execute on function public.personalization_bulk_approvals_put_many(text, jsonb) to service_role;
grant execute on function public.personalization_bulk_approvals_delete(text, text, integer) to service_role;
