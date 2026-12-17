-- ===========================================================================
-- page_form_funnel_ab_events.sql   (ADDITIVE; APPLIED to the live project, 2026-12-17)
--
-- Adds six counter-only event kinds to landing_page_events (no field values, no personal data):
--   form_start, form_submit            form funnel (first field touched / successful submit)
--   ab_view_a, ab_view_b               page view per A/B variant
--   ab_cta_a,  ab_cta_b                CTA click per A/B variant
-- and a stats function page_funnel_stats(page_id) read by the owner's Analytics tab.
-- Shape checked against the live project bzxohkrxcwodllketcpz on 2026-12-16 (constraint + record_page_event + page_stats + owner-read policy).
--
-- DOWN MIGRATION (exact SQL):
--   drop function if exists public.page_funnel_stats(text);
--   delete from public.landing_page_events where kind in ('form_start','form_submit','ab_view_a','ab_view_b','ab_cta_a','ab_cta_b');
--   alter table public.landing_page_events drop constraint if exists landing_page_events_kind_check;
--   alter table public.landing_page_events add constraint landing_page_events_kind_check
--     check (kind in ('view','play','progress_25','progress_50','progress_75','complete','cta_click','lead','like'));
--   create or replace function public.record_page_event(page_id text, kind text, contact_id text default null)
--   returns void language plpgsql security definer set search_path = '' as $f$
--   begin
--     if kind not in ('view','play','progress_25','progress_50','progress_75','complete','cta_click','lead','like') then return; end if;
--     if contact_id is not null and contact_id !~ '^[A-Za-z0-9_-]{1,80}$' then contact_id := null; end if;
--     insert into public.landing_page_events (page_id, contact_id, kind)
--     select p.id, record_page_event.contact_id, record_page_event.kind from public.landing_pages p where p.id = record_page_event.page_id and public.landing_page_is_live(p.published, p.go_live_at, p.expires_at);
--     if kind = 'view' then
--       update public.landing_pages set view_count = view_count + 1 where id = record_page_event.page_id and public.landing_page_is_live(published, go_live_at, expires_at);
--     end if;
--   end; $f$;
-- DEPENDS ON 20261216090000_landing_page_schedule_expiry.sql (landing_page_is_live, go_live_at, expires_at); apply that first.
-- APPLIED to project bzxohkrxcwodllketcpz on 2026-12-16 as page_form_funnel_ab_events, then page_funnel_stats_revoke_anon (revoke execute from anon).
-- ===========================================================================

alter table public.landing_page_events drop constraint if exists landing_page_events_kind_check;
alter table public.landing_page_events add constraint landing_page_events_kind_check
  check (kind in ('view','play','progress_25','progress_50','progress_75','complete','cta_click','lead','like',
                  'form_start','form_submit','ab_view_a','ab_view_b','ab_cta_a','ab_cta_b'));

create or replace function public.record_page_event(page_id text, kind text, contact_id text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if kind not in ('view','play','progress_25','progress_50','progress_75','complete','cta_click','lead','like',
                  'form_start','form_submit','ab_view_a','ab_view_b','ab_cta_a','ab_cta_b') then return; end if;
  if contact_id is not null and contact_id !~ '^[A-Za-z0-9_-]{1,80}$' then contact_id := null; end if;
  insert into public.landing_page_events (page_id, contact_id, kind)
  select p.id, record_page_event.contact_id, record_page_event.kind from public.landing_pages p
   where p.id = record_page_event.page_id and public.landing_page_is_live(p.published, p.go_live_at, p.expires_at);
  if kind = 'view' then
    update public.landing_pages set view_count = view_count + 1 where id = record_page_event.page_id and public.landing_page_is_live(published, go_live_at, expires_at);
  end if;
end; $$;

revoke all on function public.record_page_event(text, text, text) from public;
grant execute on function public.record_page_event(text, text, text) to anon, authenticated;

-- security invoker: the existing owner-only read policy on landing_page_events applies, so only the page's owner sees counts.
create or replace function public.page_funnel_stats(page_id text)
returns table (form_starts bigint, form_submits bigint, views_a bigint, views_b bigint, cta_a bigint, cta_b bigint)
language sql
stable
security invoker
set search_path = ''
as $$
  select count(*) filter (where e.kind = 'form_start'), count(*) filter (where e.kind = 'form_submit'),
         count(*) filter (where e.kind = 'ab_view_a'), count(*) filter (where e.kind = 'ab_view_b'),
         count(*) filter (where e.kind = 'ab_cta_a'), count(*) filter (where e.kind = 'ab_cta_b')
    from public.landing_page_events e where e.page_id = page_funnel_stats.page_id;
$$;

revoke all on function public.page_funnel_stats(text) from public;
grant execute on function public.page_funnel_stats(text) to authenticated;

revoke execute on function public.page_funnel_stats(text) from anon;
