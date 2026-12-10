-- Asserting checks for 20261211000000_personalization_bulk_approvals.sql. Any failed expectation raises and psql exits non-zero.
-- Run through supabase/tests/run-assertions.sh (fresh database with the migration applied).
\set ON_ERROR_STOP on
\pset format unaligned
\pset tuples_only on

create schema if not exists t3;
create or replace function t3.ok(label text, cond boolean) returns void language plpgsql as $$
begin
  if cond is distinct from true then raise exception 'ASSERTION FAILED: %', label; end if;
  raise notice 'ok - %', label;
end $$;
create or replace function t3.fails(label text, stmt text) returns void language plpgsql as $$
begin
  begin execute stmt; exception when others then raise notice 'ok - % (%)', label, left(sqlerrm, 70); return; end;
  raise exception 'ASSERTION FAILED (statement succeeded): %', label;
end $$;
create or replace function t3.put(u text, items jsonb) returns jsonb language sql as $$ select public.personalization_bulk_approvals_put_many(u, items) $$;
-- Direct table reads for the assertions run as the owner (the app only ever reaches the table through the RPCs).
create or replace function t3.sig(u text, h text) returns text language sql security definer as $$ select review->>'approvedSig' from public.personalization_bulk_approvals where clerk_user_id = u and host = h $$;
create or replace function t3.rev(u text, h text) returns integer language sql security definer as $$ select revision from public.personalization_bulk_approvals where clerk_user_id = u and host = h $$;
create or replace function t3.cnt(u text, h text) returns bigint language sql security definer as $$ select count(*) from public.personalization_bulk_approvals where clerk_user_id = u and host = h $$;
grant usage on schema t3 to anon, authenticated, service_role;
grant execute on all functions in schema t3 to anon, authenticated, service_role;

set role service_role;
-- a new business: expected revision 0 creates revision 1; the host is normalised
select t3.ok('new approval is created at revision 1',
  (t3.put('userB1', '[{"host":"Bella.com","campaignId":"c1","review":{"approvedSig":"s1"},"approved":true,"expectedRevision":0}]')->0->>'result') = 'ok'
  and t3.rev('userB1','bella.com') = 1);
-- a second device that never saw it cannot create over it
select t3.ok('creating over an existing row is a conflict that returns the current row',
  (t3.put('userB1', '[{"host":"bella.com","review":{"approvedSig":"s2"},"expectedRevision":0}]')->0->>'result') = 'conflict'
  and (t3.put('userB1', '[{"host":"bella.com","review":{"approvedSig":"s2"},"expectedRevision":0}]')->0->'row'->>'revision') = '1');
select t3.ok('the stored approval was not overwritten by the refused write',
  t3.sig('userB1','bella.com') = 's1');
-- the right revision wins and bumps it
select t3.ok('a write with the right revision succeeds and bumps the revision',
  (t3.put('userB1', '[{"host":"bella.com","review":{"approvedSig":"s3"},"approved":true,"expectedRevision":1}]')->0->>'result') = 'ok'
  and t3.rev('userB1','bella.com') = 2);
select t3.ok('a stale write (revision 1 again) is refused and nothing changes',
  (t3.put('userB1', '[{"host":"bella.com","review":{"approvedSig":"stale"},"expectedRevision":1}]')->0->>'result') = 'conflict'
  and t3.sig('userB1','bella.com') = 's3');
-- batches are decided one business at a time
select t3.ok('in one batch a conflict does not block the others',
  (select array_agg(r->>'result' order by r->>'host') from jsonb_array_elements(t3.put('userB1', '[{"host":"bella.com","expectedRevision":1},{"host":"new.com","expectedRevision":0}]')) r) = array['conflict','ok']);
-- a row deleted elsewhere is never resurrected by a stale device
select t3.ok('delete with a stale revision is refused', public.personalization_bulk_approvals_delete('userB1','new.com',5) = 'conflict');
select t3.ok('delete with the right revision removes it', public.personalization_bulk_approvals_delete('userB1','new.com',1) = 'ok');
select t3.ok('deleting twice reports missing', public.personalization_bulk_approvals_delete('userB1','new.com',1) = 'missing');
select t3.ok('a stale device writing to the deleted row gets a conflict, not a resurrection',
  (t3.put('userB1', '[{"host":"new.com","expectedRevision":1}]')->0->>'result') = 'conflict'
  and t3.cnt('userB1','new.com') = 0);
-- input rules
select t3.fails('an empty batch is refused', $$select t3.put('userB1', '[]')$$);
select t3.fails('more than 100 items is refused', $$select t3.put('userB1', (select jsonb_agg(jsonb_build_object('host','h'||i||'.com','expectedRevision',0)) from generate_series(1,101) i))$$);
select t3.fails('a missing host is refused', $$select t3.put('userB1', '[{"expectedRevision":0}]')$$);
select t3.fails('an empty user id is refused (list)', $$select * from public.personalization_bulk_approvals_list('')$$);
select t3.fails('an oversized review is refused by the table check', $$select t3.put('userB1', jsonb_build_array(jsonb_build_object('host','big.com','review',jsonb_build_object('x', repeat('a', 41000)),'expectedRevision',0)))$$);

-- accounts are isolated
select t3.ok('another account lists nothing of userB1''s',
  (select count(*) from public.personalization_bulk_approvals_list('userB2')) = 0);
select t3.ok('another account writing the same host gets its own row, not userB1''s',
  (t3.put('userB2', '[{"host":"bella.com","review":{"approvedSig":"B2"},"expectedRevision":0}]')->0->>'result') = 'ok'
  and t3.sig('userB1','bella.com') = 's3');
select t3.ok('userB2 cannot delete userB1''s approval (it only sees its own row)',
  public.personalization_bulk_approvals_delete('userB2','bella.com',2) = 'conflict'
  and t3.cnt('userB1','bella.com') = 1);

-- the browser roles cannot reach anything
reset role;
set role authenticated; set request.jwt.claims = '{"sub":"userB1"}';
select t3.fails('authenticated cannot read the table', $$select count(*) from public.personalization_bulk_approvals$$);
select t3.fails('authenticated cannot call list', $$select * from public.personalization_bulk_approvals_list('userB1')$$);
select t3.fails('authenticated cannot call put_many', $$select public.personalization_bulk_approvals_put_many('userB1','[{"host":"x.com"}]')$$);
reset role;
set role anon; set request.jwt.claims = '{}';
select t3.fails('anon cannot read the table', $$select count(*) from public.personalization_bulk_approvals$$);
select t3.fails('anon cannot call delete', $$select public.personalization_bulk_approvals_delete('userB1','bella.com',2)$$);
reset role;

-- row level security is fail-closed for a role that is granted the table directly but has no user id set
do $$ begin create role t3_plain nologin; exception when duplicate_object then null; end $$;
grant usage on schema public to t3_plain;
grant select on public.personalization_bulk_approvals to t3_plain;
grant usage on schema t3 to t3_plain; grant execute on all functions in schema t3 to t3_plain;
set role t3_plain;
select t3.ok('RLS: with no user id set, a directly granted role sees nothing', (select count(*) from public.personalization_bulk_approvals) = 0);
select set_config('app.clerk_user_id', 'userB1', false);
select t3.ok('RLS: with the user id set it sees only that user''s rows', (select count(*) from public.personalization_bulk_approvals) = (select count(*) from public.personalization_bulk_approvals where clerk_user_id = 'userB1') and (select count(*) from public.personalization_bulk_approvals) > 0);
reset role;
select set_config('app.clerk_user_id', '', false);
drop owned by t3_plain; drop role t3_plain;

\echo ALL BULK APPROVAL ASSERTIONS PASSED
