-- Asserting checks for the remix Video Pages migrations:
--   20261226000000_landing_page_library.sql                saved sections / templates / brand kits (VP-031, VP-038, VP-039)
--   20261227000000_landing_page_slugs.sql                  custom link names (VP-105)
--   20261227010000_landing_pages_private_visibility.sql    private pages refused to anonymous readers (VP-111)
-- Any failed expectation raises and psql exits non-zero. Run through supabase/tests/run-video-pages-assertions.sh (throwaway database).
\set ON_ERROR_STOP on
\pset format unaligned
\pset tuples_only on

create schema if not exists t80;
create or replace function t80.ok(label text, cond boolean) returns void language plpgsql as $$
begin
  if cond is distinct from true then raise exception 'ASSERTION FAILED: %', label; end if;
  raise notice 'ok - %', label;
end $$;
create or replace function t80.fails(label text, stmt text) returns void language plpgsql as $$
begin
  begin execute stmt; exception when others then raise notice 'ok - % (%)', label, left(sqlerrm, 80); return; end;
  raise exception 'ASSERTION FAILED (statement succeeded): %', label;
end $$;
-- act as a signed-in owner (the JWT `sub` the policies read) or as anon / the service role
create or replace function t80.as_user(u text) returns void language plpgsql as $$
begin perform set_config('request.jwt.claims', json_build_object('sub', u, 'role', 'authenticated')::text, false); end $$;
-- rows touched by a data-changing statement, run with the CURRENT role (so RLS applies)
create or replace function t80.n(stmt text) returns bigint language plpgsql as $$
declare c bigint; begin execute stmt; get diagnostics c = row_count; return c; end $$;
grant usage on schema t80 to anon, authenticated, service_role;
grant execute on all functions in schema t80 to anon, authenticated, service_role;

-- fixtures (as the table owner): pages for owner A and owner B
insert into public.landing_pages (id, clerk_user_id, title, video_url, published, config) values
  ('PageOfUserA01', 'userA', 'A page', 'https://cdn.test/a.mp4', true, '{}'),
  ('PageOfUserB01', 'userB', 'B page', 'https://cdn.test/b.mp4', true, '{}'),
  ('PagePrivate01', 'userA', 'Private page', 'https://cdn.test/p.mp4', true, '{"publish":{"visibility":"private"}}'),
  ('PageUnlisted1', 'userA', 'Unlisted page', 'https://cdn.test/u.mp4', true, '{"publish":{"visibility":"unlisted"}}');

-- =============================================================== library items (VP-031, VP-038, VP-039)
set role authenticated; select t80.as_user('userA');
insert into public.landing_page_library_items (kind, item_id, name, data) values
  ('section', 'sec_1', 'Pricing band', '{"id":"sec_1","kind":"section","item":{"type":"TextBlock","props":{}}}'),
  ('template', 'tpl_1', 'Spring offer', '{"id":"tpl_1","kind":"template","config":{"puck":{"content":[]}}}'),
  ('brand_kit', 'kit_1', 'Joe brand', '{"id":"kit_1","kind":"kit","kit":{"colors":["#b91c1c"]}}');
select t80.ok('owner A can save a section, a template and a brand kit (owner id comes from the JWT)',
  (select count(*) from public.landing_page_library_items) = 3
  and (select bool_and(clerk_user_id = 'userA') from public.landing_page_library_items));
select t80.ok('owner A can update their own item', t80.n($q$update public.landing_page_library_items set version = 2, name = 'Pricing band v2' where item_id = 'sec_1'$q$) = 1);
select t80.fails('owner A cannot hand an item to another owner', $$update public.landing_page_library_items set clerk_user_id = 'userB' where item_id = 'sec_1'$$);
select t80.fails('owner A cannot write a row for another owner', $$insert into public.landing_page_library_items (clerk_user_id, kind, item_id, name, data) values ('userB', 'section', 'x', 'x', '{}')$$);

select t80.as_user('userB');
select t80.ok('another owner sees 0 of A''s items', (select count(*) from public.landing_page_library_items) = 0);
select t80.ok('another owner cannot update A''s items (0 rows)', t80.n($q$update public.landing_page_library_items set name = 'hijack'$q$) = 0);
select t80.ok('another owner cannot delete A''s items (0 rows)', t80.n($q$delete from public.landing_page_library_items$q$) = 0);
-- same item id for a different owner is a different row (the owner is part of the key)
insert into public.landing_page_library_items (kind, item_id, name, data) values ('section', 'sec_1', 'B''s own', '{"id":"sec_1"}');
select t80.ok('the same item id under another owner is its own row', (select count(*) from public.landing_page_library_items) = 1);

reset role; set role anon; select t80.as_user('userA');
select t80.fails('anon cannot read items', $$select * from public.landing_page_library_items$$);
select t80.fails('anon cannot write items', $$insert into public.landing_page_library_items (clerk_user_id, kind, item_id, name, data) values ('userA', 'section', 'z', 'z', '{}')$$);

reset role;
select t80.ok('the service role (the app routes) sees every owner''s rows, which is why every route filters by the signed-in owner',
  (select count(*) from public.landing_page_library_items) = 4);
select t80.fails('a kind outside section / template / brand_kit is refused', $$insert into public.landing_page_library_items (clerk_user_id, kind, item_id, name, data) values ('userA', 'page', 'p', 'p', '{}')$$);
select t80.fails('a name over 60 characters is refused', $$insert into public.landing_page_library_items (clerk_user_id, kind, item_id, name, data) values ('userA', 'section', 'long', repeat('x', 61), '{}')$$);
select t80.fails('item data must be an object', $$insert into public.landing_page_library_items (clerk_user_id, kind, item_id, name, data) values ('userA', 'section', 'arr', 'arr', '[]')$$);
select t80.fails('item data over 200000 bytes is refused', $$insert into public.landing_page_library_items (clerk_user_id, kind, item_id, name, data) values ('userA', 'section', 'big', 'big', jsonb_build_object('x', (select string_agg(md5(i::text), '') from generate_series(1, 8000) i)))$$);
-- the cap: 100 per owner and kind; replacing an existing item at the cap is still allowed
insert into public.landing_page_library_items (clerk_user_id, kind, item_id, name, data)
  select 'userC', 'section', 'sec_' || i, 'Section ' || i, '{}' from generate_series(1, 100) i;
select t80.fails('the 101st item of one kind is refused (54000)', $$insert into public.landing_page_library_items (clerk_user_id, kind, item_id, name, data) values ('userC', 'section', 'sec_101', 'one more', '{}')$$);
select t80.ok('replacing an item at the cap (upsert) is allowed',
  t80.n($q$insert into public.landing_page_library_items (clerk_user_id, kind, item_id, name, data) values ('userC', 'section', 'sec_7', 'Section 7 again', '{"v":2}')
              on conflict (clerk_user_id, kind, item_id) do update set name = excluded.name, data = excluded.data$q$) = 1
  and (select count(*) from public.landing_page_library_items where clerk_user_id = 'userC') = 100);
select t80.ok('the cap is per kind and per owner', t80.n($q$insert into public.landing_page_library_items (clerk_user_id, kind, item_id, name, data) values ('userC', 'template', 'tpl_1', 'T', '{}'), ('userD', 'section', 'sec_1', 'S', '{}')$q$) = 2);


-- =============================================================== custom link names (VP-105)
update public.landing_pages set slug = 'joes-pizza' where id = 'PageOfUserA01';
select t80.ok('a valid link name can be claimed', (select slug from public.landing_pages where id = 'PageOfUserA01') = 'joes-pizza');
select t80.fails('the same name in another case is refused (case-insensitive unique)', $$update public.landing_pages set slug = 'joes-pizza' where id = 'PageOfUserB01'$$);
select t80.fails('a reserved name is refused', $$update public.landing_pages set slug = 'admin' where id = 'PageOfUserB01'$$);
select t80.fails('a too short name is refused', $$update public.landing_pages set slug = 'ab' where id = 'PageOfUserB01'$$);
select t80.fails('upper case is refused', $$update public.landing_pages set slug = 'Joes-Pizza2' where id = 'PageOfUserB01'$$);
select t80.fails('a double hyphen is refused', $$update public.landing_pages set slug = 'joes--pizza' where id = 'PageOfUserB01'$$);
update public.landing_pages set slug = null where id = 'PageOfUserA01';
update public.landing_pages set slug = 'joes-pizza' where id = 'PageOfUserB01';
select t80.ok('a released name can be claimed by another page', (select slug from public.landing_pages where id = 'PageOfUserB01') = 'joes-pizza');
select t80.ok('two pages may both have no name', (select count(*) from public.landing_pages where slug is null) >= 2);

-- =============================================================== private pages (VP-111)
select t80.ok('landing_page_private_enforced() reports the migration is applied', public.landing_page_private_enforced());
select t80.ok('landing_page_is_private reads config.publish.visibility', public.landing_page_is_private('{"publish":{"visibility":"private"}}') and not public.landing_page_is_private('{"publish":{"visibility":"unlisted"}}') and not public.landing_page_is_private('{}') and not public.landing_page_is_private(null));
set role anon; select t80.as_user('nobody');
select t80.ok('anon reads a public page', (select count(*) from public.landing_pages where id = 'PageOfUserB01') = 1);
select t80.ok('anon reads an unlisted page (anyone with the link)', (select count(*) from public.landing_pages where id = 'PageUnlisted1') = 1);
select t80.ok('anon CANNOT read a private page, by id', (select count(*) from public.landing_pages where id = 'PagePrivate01') = 0);
select t80.ok('anon CANNOT find a private page by listing published pages', (select count(*) from public.landing_pages where published = true and title = 'Private page') = 0);
reset role; set role authenticated; select t80.as_user('userB');
select t80.ok('another signed-in owner CANNOT read the private page', (select count(*) from public.landing_pages where id = 'PagePrivate01') = 0);
select t80.as_user('userA');
select t80.ok('the owner CAN still read their own private page', (select count(*) from public.landing_pages where id = 'PagePrivate01') = 1);
reset role;
select t80.ok('the service role reads it too (the server function filters by owner itself)', (select count(*) from public.landing_pages where id = 'PagePrivate01') = 1);
update public.landing_pages set config = '{"publish":{"visibility":"unlisted"}}' where id = 'PagePrivate01';
set role anon; select t80.as_user('nobody'); select t80.ok('switching a page from private to unlisted opens it again', (select count(*) from public.landing_pages where id = 'PagePrivate01') = 1);
reset role;
update public.landing_pages set expires_at = now() - interval '1 day' where id = 'PageUnlisted1';
set role anon; select t80.as_user('nobody'); select t80.ok('the schedule window still applies (expired page stays hidden)', (select count(*) from public.landing_pages where id = 'PageUnlisted1') = 0);
reset role;
do $$ begin raise notice 'ALL VIDEO PAGES REMIX ASSERTIONS PASSED'; end $$;
