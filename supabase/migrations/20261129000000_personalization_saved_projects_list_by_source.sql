-- Source-scoped saved-project list.
-- Subset of 20261102000000_lead_finder_personalization.sql that was never
-- applied in production. project/route.ts falls back to the plain list while
-- this function is missing, which can drop a source older than the caller's
-- 50 newest projects. Idempotent.

create or replace function public.personalization_saved_projects_list_by_source(
  p_clerk_user_id text,
  p_source_id text
)
returns setof public.personalization_saved_projects
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if p_clerk_user_id is null or p_clerk_user_id = '' then
    raise exception 'personalization_saved_projects_list_by_source: clerk_user_id is required'
      using errcode = '28000';
  end if;
  if p_source_id is null or p_source_id = '' then
    raise exception 'personalization_saved_projects_list_by_source: source_id is required'
      using errcode = '22023';
  end if;
  perform set_config('app.clerk_user_id', p_clerk_user_id, true);
  return query
    select * from public.personalization_saved_projects
    where clerk_user_id = p_clerk_user_id
      and source->>'id' = p_source_id
    order by updated_at desc
    limit 50;
end;
$$;

create index if not exists personalization_saved_projects_user_source_updated_idx
  on public.personalization_saved_projects (clerk_user_id, (source->>'id'), updated_at desc);

revoke all on function public.personalization_saved_projects_list_by_source(text, text) from public, anon, authenticated;
grant execute on function public.personalization_saved_projects_list_by_source(text, text) to service_role;
