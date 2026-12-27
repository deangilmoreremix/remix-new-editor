-- ===========================================================================
-- landing_pages_private_visibility.sql — a "private" Video Page is refused to anonymous readers by the DATABASE (VP-111)
--
-- config.publish.visibility is 'public' | 'unlisted' | 'private'. 'unlisted' is only "anyone with the link"; 'private' means only the
-- owner. The public read policy "Anyone reads published landing pages" (anon + authenticated visitors) is replaced so a page whose
-- config.publish.visibility is 'private' is not returned to a visitor at all, whatever the browser asks for. Owners are unaffected:
-- "Owners read own landing pages" still returns their own rows, so the editor and its preview keep working.
--
--   public.landing_page_is_private(config jsonb)       the one definition of "private", used by the policy
--   public.landing_page_private_enforced()             true: the server function calls this to learn that this migration is applied;
--                                                      until it exists, the editor does NOT offer "private" (no false promise)
--
-- Additive and idempotent (safe to run twice). Rebuilds the policy on top of landing_page_is_live (20261216090000), so the
-- schedule / expiry window keeps working.
-- NOT APPLIED by this change.
--
-- ROLLBACK (pages that were saved as private become readable by anyone with the link again; flip them to unlisted first if that matters):
--   drop policy if exists "Anyone reads published landing pages" on public.landing_pages;
--   create policy "Anyone reads published landing pages" on public.landing_pages
--     for select to anon, authenticated using (public.landing_page_is_live(published, go_live_at, expires_at));
--   drop function if exists public.landing_page_private_enforced();
--   drop function if exists public.landing_page_is_private(jsonb);
-- ===========================================================================

create or replace function public.landing_page_is_private(p_config jsonb)
returns boolean
language sql
immutable
set search_path to ''
as $function$
  select coalesce(case when jsonb_typeof(p_config) = 'object' then p_config #>> '{publish,visibility}' end, 'public') = 'private';
$function$;

create or replace function public.landing_page_private_enforced()
returns boolean
language sql
immutable
set search_path to ''
as $function$ select true; $function$;
revoke all on function public.landing_page_private_enforced() from public, anon;
grant execute on function public.landing_page_private_enforced() to authenticated, service_role;

drop policy if exists "Anyone reads published landing pages" on public.landing_pages;
create policy "Anyone reads published landing pages" on public.landing_pages
  for select to anon, authenticated
  using (public.landing_page_is_live(published, go_live_at, expires_at) and not public.landing_page_is_private(config));
