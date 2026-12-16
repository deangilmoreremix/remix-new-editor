-- ===========================================================================
-- page_video_responses.sql
--
-- Video Pages: "Video response request". A visitor of a live page records (or uploads) a short video reply, the
-- page owner reviews it in the Leads tab. This migration adds ONE table. It is additive: it changes no existing
-- table, function, policy or grant.
--
-- How rows get in and files get out (nothing is exposed to visitors):
--   * INSERT: only the edge function supabase/functions/video-response, with the service role. It checks that the
--     page is live (landing_page_is_live), rate-limits, enforces the size / duration / type caps, writes the file
--     to the PRIVATE storage bucket `page-video-responses` and inserts the row. anon / authenticated have no INSERT
--     grant and no INSERT policy, so nobody can add a row from a browser.
--   * SELECT / UPDATE (status only) / DELETE: the page owner only, by the same Clerk-subject rule the other
--     landing_page_* tables use (auth.jwt() ->> 'sub' = clerk_user_id). A visitor, an anonymous caller and another
--     signed-in user see 0 rows.
--   * The file itself: never read from the browser. The owner asks the edge function for a short-lived signed URL
--     (it verifies the row is theirs through RLS first) and the function also deletes the file when a row is deleted.
--
-- The storage bucket is NOT created here (create it in the dashboard, see docs/slices/video-responses.md):
--   name page-video-responses, PRIVATE, file size limit 52428800 (50 MiB), allowed mime types video/webm, video/mp4.
--   No storage.objects policies are needed or wanted (only the service role touches it).
--
-- APPLY BEFORE deploying the edge function and the app change.
--
-- DOWN (exact; run as one block. Deleting the table does not delete files in the bucket: empty the bucket first
-- from the dashboard or with the service role if the recordings must go too):
--
-- drop table if exists public.landing_page_video_responses cascade;
--
-- (the cascade removes the table's policies, indexes, constraints and grants with it; nothing else depends on it.)
-- ===========================================================================

create table if not exists public.landing_page_video_responses (
  id uuid primary key default gen_random_uuid(),
  page_id text not null references public.landing_pages (id) on delete cascade,
  -- Copied from the page row by the edge function, so the owner rule needs no join.
  clerk_user_id text not null,
  -- The personal link (?c=) the visitor came from, when there was one. The contact may be removed later.
  contact_id text references public.landing_page_contacts (id) on delete set null,
  storage_path text not null
    check (char_length(storage_path) between 10 and 300 and storage_path !~ '\.\.' and storage_path !~ '^/'),
  mime text not null check (mime in ('video/webm', 'video/mp4')),
  duration_s numeric(6, 1) not null check (duration_s > 0 and duration_s <= 125),
  size_bytes bigint not null check (size_bytes > 0 and size_bytes <= 52428800),
  -- Required: a row cannot exist without the visitor's consent, and the wording they agreed to is kept.
  consent_at timestamptz not null,
  consent_text text not null check (char_length(consent_text) between 1 and 500),
  name text check (name is null or char_length(name) <= 120),
  email text check (email is null or (char_length(email) <= 254 and email ~ '^[^[:space:]@]+@[^[:space:]@]+$')),
  status text not null default 'new' check (status in ('new', 'seen', 'archived')),
  created_at timestamptz not null default now(),
  constraint landing_page_video_responses_path_unique unique (storage_path)
);

create index if not exists landing_page_video_responses_page_idx
  on public.landing_page_video_responses (page_id, created_at desc);
create index if not exists landing_page_video_responses_owner_idx
  on public.landing_page_video_responses (clerk_user_id, status);
create index if not exists landing_page_video_responses_contact_idx
  on public.landing_page_video_responses (contact_id) where contact_id is not null;

alter table public.landing_page_video_responses enable row level security;

-- Privileges first: no INSERT for anyone (the edge function uses the service role), UPDATE only on `status`.
revoke all on public.landing_page_video_responses from public, anon, authenticated;
grant select, delete on public.landing_page_video_responses to anon, authenticated;
grant update (status) on public.landing_page_video_responses to anon, authenticated;

drop policy if exists "Owners read own video responses" on public.landing_page_video_responses;
create policy "Owners read own video responses"
  on public.landing_page_video_responses for select to anon, authenticated
  using ((select auth.jwt() ->> 'sub') = clerk_user_id);

drop policy if exists "Owners update own video responses" on public.landing_page_video_responses;
create policy "Owners update own video responses"
  on public.landing_page_video_responses for update to anon, authenticated
  using ((select auth.jwt() ->> 'sub') = clerk_user_id)
  with check ((select auth.jwt() ->> 'sub') = clerk_user_id);

drop policy if exists "Owners delete own video responses" on public.landing_page_video_responses;
create policy "Owners delete own video responses"
  on public.landing_page_video_responses for delete to anon, authenticated
  using ((select auth.jwt() ->> 'sub') = clerk_user_id);

comment on table public.landing_page_video_responses is
  'Visitor video replies to a Video Page. Written only by the video-response edge function (service role); owner-only reads. Files live in the private bucket page-video-responses.';
