-- Asserting checks for content_library ownership (20261210120000_content_library_owner_only.sql). Runs after 50 in the
-- same database (reuses the t.* helpers). Any failed expectation raises and psql exits non-zero.
\set ON_ERROR_STOP on
\pset format unaligned
\pset tuples_only on

reset role;
set role authenticated; set request.jwt.claims = '{"sub":"userA"}';
insert into public.content_library(filename, type, url, storage_path, mime_type)
  values ('a.mp4', 'video', 'https://x.test/a.mp4', 'userA/a.mp4', 'video/mp4');
select t.ok('owner id comes from the token', (select count(*) from public.content_library where uploaded_by = 'userA') = 1);
select t.fails('A cannot add a row as B', $q$insert into public.content_library(filename, type, url, storage_path, mime_type, uploaded_by) values ('b', 'video', 'https://x.test/b', 'b', 'video/mp4', 'userB')$q$);

set request.jwt.claims = '{"sub":"userB"}';
select t.ok('B sees no rows of A', (select count(*) from public.content_library) = 0);
delete from public.content_library;
select t.fails('B cannot change rows', $q$update public.content_library set filename = 'x'$q$);
select t.fails('B cannot truncate', $q$truncate public.content_library$q$);
reset role;
select t.ok('A''s row is still there', (select count(*) from public.content_library where uploaded_by = 'userA') = 1);

set role anon; set request.jwt.claims = '{}';
select t.fails('anon cannot read', $q$select count(*) from public.content_library$q$);
select t.fails('anon cannot insert', $q$insert into public.content_library(filename, type, url, storage_path, mime_type, uploaded_by) values ('c', 'video', 'https://x.test/c', 'c', 'video/mp4', 'anonymous')$q$);
reset role;

set role authenticated; set request.jwt.claims = '{"sub":"userA"}';
delete from public.content_library;
reset role;
select t.ok('A deletes own row', (select count(*) from public.content_library) = 0);
\echo ALL CONTENT LIBRARY ASSERTIONS PASSED
