-- Prospect engagement scores and the "hot prospect" alert.
--
-- Each prospect (a contact when the link is personalised, otherwise the anonymous viewer hash) earns points once per
-- milestone: first view, play, 50% watched, 90% watched / finished, a re-watch, a click, a return visit, a lead form.
-- Points reuse the owner's existing Retarget rule weights (retarget_rules.weights, via _rule_weights); "view" and "play"
-- are new keys with small defaults. A repeated event never earns twice (primary key on the award), so a refresh cannot
-- inflate a score. When a prospect's total first reaches the owner's threshold, ONE "hot prospect" alert is raised.
--
-- Additive and idempotent: new tables/functions, one new preferences column, `create or replace trigger`. Nothing is dropped
-- and no existing rows are changed. The alert contains no names, e-mail addresses or links; it only says that someone is hot.

-- ---------------------------------------------------------------- preferences
-- The score a prospect must reach before the alert is raised (the Retarget "interest" threshold is a different, per-session number).
alter table public.retarget_preferences
  add column if not exists hot_prospect_threshold integer not null default 100;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'retarget_preferences_hot_prospect_threshold_check') then
    alter table public.retarget_preferences
      add constraint retarget_preferences_hot_prospect_threshold_check check (hot_prospect_threshold between 20 and 1000);
  end if;
end $$;

-- ---------------------------------------------------------------- tables
-- One row per prospect per owner. prospect_key is 'c:<contact>' (personalised video link), 'p:<contact>' (landing page contact)
-- or 'v:<viewer hash>' (anonymous viewer). hot_at is set once, when the threshold is first reached.
create table if not exists public.prospect_engagement (
  clerk_user_id text not null,
  prospect_key text not null check (prospect_key ~ '^[cpv]:[A-Za-z0-9_-]{1,80}$'),
  contact_id text,
  viewer_hash text,
  score integer not null default 0 check (score >= 0),
  hot_at timestamptz,
  last_event_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  primary key (clerk_user_id, prospect_key)
);
create index if not exists prospect_engagement_score_idx on public.prospect_engagement (clerk_user_id, score desc);

-- Points already earned. The primary key is what makes scoring idempotent.
create table if not exists public.prospect_engagement_awards (
  clerk_user_id text not null,
  prospect_key text not null,
  milestone text not null check (char_length(milestone) <= 200),
  points integer not null check (points > 0),
  created_at timestamptz not null default now(),
  primary key (clerk_user_id, prospect_key, milestone),
  foreign key (clerk_user_id, prospect_key) references public.prospect_engagement (clerk_user_id, prospect_key) on delete cascade
);

alter table public.prospect_engagement enable row level security;
alter table public.prospect_engagement_awards enable row level security;
drop policy if exists "Owners read own prospect engagement" on public.prospect_engagement;
create policy "Owners read own prospect engagement" on public.prospect_engagement for select to authenticated
  using ((select auth.jwt() ->> 'sub') = clerk_user_id);
-- Only the triggers below write these tables. The award log has no client access at all.
revoke all on public.prospect_engagement from anon, authenticated;
revoke all on public.prospect_engagement_awards from anon, authenticated;
grant select on public.prospect_engagement to authenticated;

-- ---------------------------------------------------------------- scoring
create or replace function public._engagement_points(p_owner text)
returns jsonb
language sql
stable
set search_path = ''
as $$ select '{"view":2,"play":5}'::jsonb || public._rule_weights(p_owner); $$;

-- Earn the points for one milestone (once), add them to the prospect's score, and raise the alert the first time the
-- threshold is reached. Never raises: a scoring problem must not break event ingestion.
create or replace function public._award_engagement(
  p_owner text, p_key text, p_contact text, p_viewer text, p_milestone text, p_kind text
) returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  pts integer;
  inserted integer;
  new_score integer;
  threshold integer;
  became_hot boolean;
begin
  if p_owner is null or p_key is null then return; end if;
  pts := coalesce((public._engagement_points(p_owner) ->> p_kind)::integer, 0);
  if pts <= 0 then return; end if;

  insert into public.prospect_engagement (clerk_user_id, prospect_key, contact_id, viewer_hash)
    values (p_owner, p_key, p_contact, p_viewer)
    on conflict (clerk_user_id, prospect_key) do nothing;

  insert into public.prospect_engagement_awards (clerk_user_id, prospect_key, milestone, points)
    values (p_owner, p_key, left(p_milestone, 200), pts)
    on conflict do nothing;
  get diagnostics inserted = row_count;
  if inserted = 0 then return; end if; -- already earned: no change

  update public.prospect_engagement set score = score + pts, last_event_at = now()
   where clerk_user_id = p_owner and prospect_key = p_key
  returning score into new_score;

  threshold := coalesce((select hot_prospect_threshold from public.retarget_preferences where clerk_user_id = p_owner), 100);
  if new_score >= threshold then
    update public.prospect_engagement set hot_at = now()
     where clerk_user_id = p_owner and prospect_key = p_key and hot_at is null
    returning true into became_hot;
    if became_hot then
      perform public.emit_notification_for(
        p_owner, 'hot_prospect_reached', 'hot_prospects', 'A prospect is heating up',
        'Someone reached your hot-prospect score of ' || threshold || '. Open Retarget to see who.',
        'high', null, null, null,
        jsonb_build_object('score', new_score, 'threshold', threshold),
        'hotp:' || p_key);
    end if;
  end if;
exception when others then
  null;
end;
$$;
revoke all on function public._engagement_points(text) from public, anon, authenticated;
revoke all on function public._award_engagement(text, text, text, text, text, text) from public, anon, authenticated;

-- ---------------------------------------------------------------- video events
create or replace function public._on_video_event_engagement()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  kind text;
  owner text;
  proj jsonb;
  s record;
  key text;
  lbl text;
  ms text;
begin
  kind := case new.type
    when 'page_open' then 'view'
    when 'play' then 'play'
    when 'progress_50' then 'watch50'
    when 'progress_90' then 'watch90'
    when 'complete' then 'watch90'
    when 'replay' then 'rewatch'
    when 'section_rewatch' then 'rewatch'
    when 'return' then 'return'
    when 'lead_submit' then 'lead'
    when 'cta_click' then 'click'
    when 'call_click' then 'click'
    when 'product_select' then 'click'
    when 'overlay_click' then 'click'
    else null
  end;
  if kind is null then return new; end if;

  select viewer_hash, contact_id into s from public.video_view_sessions where id = new.session_id;
  if not found then return new; end if;
  key := case when s.contact_id is not null then 'c:' || s.contact_id
              when s.viewer_hash is not null then 'v:' || s.viewer_hash end;
  if key is null then return new; end if;

  select clerk_user_id, project into owner, proj from public.published_videos where id = new.video_id;
  if owner is null then return new; end if;

  if kind = 'click' then
    lbl := public._clip_label(proj, new.clip_id);
    if public._is_pricing_label(lbl) then kind := 'pricing'; end if;
    ms := kind || ':' || new.video_id::text || ':' || coalesce(new.clip_id, '');
  else
    ms := kind || ':' || new.video_id::text;
  end if;

  perform public._award_engagement(owner, key, s.contact_id, s.viewer_hash, ms, kind);
  return new;
exception when others then
  return new;
end;
$$;
revoke all on function public._on_video_event_engagement() from public, anon, authenticated;

create or replace trigger video_events_engagement
  after insert on public.video_events
  for each row execute function public._on_video_event_engagement();

-- ---------------------------------------------------------------- landing page events
-- Landing pages are created by an earlier, separate migration; this part is skipped where they do not exist.
do $$
begin
  if to_regclass('public.landing_page_events') is not null and to_regclass('public.landing_pages') is not null then
    execute $f$
      create or replace function public._on_landing_event_engagement()
      returns trigger
      language plpgsql
      security definer
      set search_path = ''
      as $body$
      declare
        kind text;
        owner text;
      begin
        if new.contact_id is null then return new; end if;
        kind := case new.kind
          when 'view' then 'view'
          when 'play' then 'play'
          when 'progress_50' then 'watch50'
          when 'complete' then 'watch90'
          when 'cta_click' then 'click'
          when 'lead' then 'lead'
          else null
        end;
        if kind is null then return new; end if;
        select clerk_user_id into owner from public.landing_pages where id = new.page_id;
        if owner is null then return new; end if;
        perform public._award_engagement(owner, 'p:' || new.contact_id, new.contact_id, null, kind || ':' || new.page_id, kind);
        return new;
      exception when others then
        return new;
      end;
      $body$
    $f$;
    execute 'revoke all on function public._on_landing_event_engagement() from public, anon, authenticated';
    execute 'create or replace trigger landing_page_events_engagement after insert on public.landing_page_events for each row execute function public._on_landing_event_engagement()';
  end if;
end $$;
