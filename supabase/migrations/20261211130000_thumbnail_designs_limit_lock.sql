-- Two devices saving at once could each see 199 live designs and both insert the 200th.
-- Serialize inserts per owner so the limit holds. Additive: replaces the guard function only.
create or replace function public.thumbnail_designs_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  -- an absurd client clock must not pin a design as "newest forever"
  new.updated_at := least(coalesce(new.updated_at, now()), now() + interval '1 day');
  if tg_op = 'UPDATE' then
    -- a late-arriving older write (another device finishing last) must not overwrite a newer edit or a delete
    if new.updated_at < old.updated_at then
      return null;
    end if;
    new.created_at := old.created_at;
  else
    if new.deleted_at is null then
      -- one insert per owner at a time until this transaction ends, so the count below cannot go stale
      perform pg_advisory_xact_lock(hashtextextended('thumbnail_designs:' || new.clerk_user_id, 0));
      if (select count(*) from public.thumbnail_designs d
          where d.clerk_user_id = new.clerk_user_id and d.deleted_at is null) >= 200 then
        raise exception 'thumbnail_designs: limit of 200 saved designs reached' using errcode = 'check_violation';
      end if;
    end if;
  end if;
  return new;
end;
$$;

revoke execute on function public.thumbnail_designs_guard() from public, anon, authenticated;
