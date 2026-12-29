-- ===========================================================================
-- unify_video_replies.sql
--
-- ONE design for a visitor's video reply on a Video Page, shared by remix-new-editor and OpenHiggsBolt (same Supabase project):
--   private bucket `page-video-responses` + table `landing_page_video_responses` + the `video-response` edge function.
-- The older OpenHiggsBolt bucket `page-responses` (and the `VIDEO REPLY` answer on landing_page_leads) is kept READ-ONLY for
-- anything already stored; nothing new is written there.
--
-- Additive and idempotent. Changes no existing policy, loosens no limit, never makes a bucket public.
--   * bucket: re-asserts private / 50 MiB / WebM + MP4 (it already exists with these values; this only guards against drift).
--   * new nullable columns: submission_id (retry key), message, attribution (campaign / prospect fields), lead_id (the
--     landing_page_leads row OpenHiggsBolt also writes for delivery), review (owner's approve / reject; NULL = pending).
--   * the owner may now UPDATE `review` as well as `status` (same owner-only policy as before).
--
-- APPLY BEFORE deploying the changed edge function (it writes the new columns). Apply from either repo: the file is identical.
--
-- DOWN (exact):
--   drop function if exists public.owns_landing_page(text);
--   drop index if exists public.landing_page_video_responses_submission_uidx;
--   revoke update (review) on public.landing_page_video_responses from anon, authenticated;
--   alter table public.landing_page_video_responses
--     drop column if exists review, drop column if exists lead_id, drop column if exists attribution,
--     drop column if exists message, drop column if exists submission_id;
-- ===========================================================================

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('page-video-responses', 'page-video-responses', false, 52428800, array['video/webm', 'video/mp4'])
on conflict (id) do update
  set public = false, file_size_limit = 52428800, allowed_mime_types = array['video/webm', 'video/mp4'];

-- The table is created by remix-new-editor's migration 20261216120000_page_video_responses.sql. That one must be applied first. On a
-- database that does not have the table yet (for example one built only from OpenHiggsBolt's migrations) the block below does
-- nothing and says so; apply 20261216120000 and then run this file again (it is idempotent).
do $$
begin
  if to_regclass('public.landing_page_video_responses') is null then
    raise notice 'unify_video_replies: public.landing_page_video_responses does not exist yet; apply 20261216120000_page_video_responses.sql first, then re-run this file. Skipping the column changes.';
    return;
  end if;

  alter table public.landing_page_video_responses
    add column if not exists submission_id text,
    add column if not exists message text,
    add column if not exists attribution jsonb,
    add column if not exists review text;
  if to_regclass('public.landing_page_leads') is not null then
    alter table public.landing_page_video_responses
      add column if not exists lead_id bigint references public.landing_page_leads (id) on delete set null;
  else
    alter table public.landing_page_video_responses add column if not exists lead_id bigint;
  end if;

  -- attribution size: both apps cap the compact JSON at 600 characters (capAttribution). PostgreSQL's jsonb::text adds a space after every
  -- ':' and ',', so the stored text can be longer: the smallest possible field is `"a":1,` (6 characters compact, 8 as jsonb text), so
  -- 600 compact characters can become at most 600 * 8 / 6 = 800 characters, plus 2 for the braces. The limit below (1200) is therefore
  -- never reached by anything the apps accept, and still bounds what a row can hold.
  alter table public.landing_page_video_responses drop constraint if exists landing_page_video_responses_unify_checks;
  alter table public.landing_page_video_responses add constraint landing_page_video_responses_unify_checks check (
    (submission_id is null or submission_id ~ '^[A-Za-z0-9_-]{6,80}$')
    and (message is null or char_length(message) <= 400)
    and (attribution is null or (jsonb_typeof(attribution) = 'object' and char_length(attribution::text) <= 1200))
    and (review is null or review in ('approved', 'rejected'))
  );

  create unique index if not exists landing_page_video_responses_submission_uidx
    on public.landing_page_video_responses (page_id, submission_id) where submission_id is not null;

  grant update (review) on public.landing_page_video_responses to anon, authenticated;
end $$;

-- Ownership check for the edge function, evaluated by the database on the CALLER's token (PostgREST verifies the signature; the
-- function compares the verified `sub` with the page owner). SECURITY INVOKER, so it grants nothing the caller could not already do.
-- plpgsql: the body is not validated at creation, so this file still applies on a database without landing_pages (the function then
-- simply returns an error at call time and the caller fails closed).
create or replace function public.owns_landing_page(p_page text)
returns boolean
language plpgsql
stable
security invoker
set search_path = public, pg_temp
as $fn$
begin
  return exists (
    select 1 from public.landing_pages
    where id = p_page and clerk_user_id = (select auth.jwt() ->> 'sub')
  );
end
$fn$;
revoke all on function public.owns_landing_page(text) from public;
grant execute on function public.owns_landing_page(text) to anon, authenticated;
