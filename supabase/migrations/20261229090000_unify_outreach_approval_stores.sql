-- ===========================================================================
-- unify_outreach_approval_stores.sql  -  ONE store for Video Outreach research approvals
--
-- NOT APPLIED. Written for review; the owner applies it. Identical file in OpenHiggsBolt and remix-new-editor (same version, same name).
--
-- Both apps share the Supabase project. Two pairs of tables did the same job:
--   outreach_prospect_reviews / outreach_business_profiles   (OpenHiggsBolt, 20261211090000_outreach_reviews.sql)
--   outreach_research_profiles / outreach_research_approvals  (remix-new-editor, 20261211100000_outreach_research_sync.sql)
-- The surviving pair is outreach_research_*  (see docs/video-outreach/IMPLEMENTATION.md "One approval store"). Both apps now read and write only
-- those two tables; the old pair is only READ, as a fallback.
--
-- This file ONLY COPIES rows. It is additive and idempotent:
--   * no table, column, policy, trigger or grant is created, changed or dropped; the row-level security of the surviving tables is untouched
--     (owner-only, clerk_user_id = JWT `sub`, per-command policies, owner cannot change, revision advances by exactly one);
--   * every copied row keeps its owner (clerk_user_id), so no row can move to another account;
--   * `on conflict do nothing`: running it again, or running it after the apps already wrote a row, never overwrites anything;
--   * if an old table does not exist, that part is skipped;
--   * the old tables are left exactly as they are (still readable, never dropped here).
-- Row ids are computed exactly like apps/video-outreach/src/lib/outreach/review/approvalContract.js (sha-256 hex):
--   campaign_id = the key if it matches ^[A-Za-z0-9_-]{4,64}$ and is not 'ohb_business', else 'c' || first 40 hex of sha256(key)
--   contact_id  = 'h' || sha256(contact_key)   (prospect review)      'b' || sha256(business_key) under campaign_id 'ohb_business' (approved business)
--   record      = { approvalReview: {...} }  or  { businessApproval: {...} }, with the old values copied verbatim (rev, items, facts, seen_in ...)
--
-- Run as the migration owner (it bypasses row-level security, which is why the owner column is copied explicitly).
-- ===========================================================================

do $$
begin
  if to_regclass('public.outreach_prospect_reviews') is not null and to_regclass('public.outreach_research_approvals') is not null then
    insert into public.outreach_research_approvals (clerk_user_id, campaign_id, contact_id, record, page, revision, created_at, updated_at)
    select
      r.clerk_user_id,
      case when r.campaign_key ~ '^[A-Za-z0-9_-]{4,64}$' and r.campaign_key <> 'ohb_business'
           then r.campaign_key
           else 'c' || left(encode(sha256(convert_to(r.campaign_key, 'utf8')), 'hex'), 40) end,
      'h' || encode(sha256(convert_to(r.contact_key, 'utf8')), 'hex'),
      jsonb_build_object('approvalReview', jsonb_build_object(
        'v', 1, 'contactKey', r.contact_key, 'businessKey', r.business_key, 'rev', r.rev,
        'profileRevision', r.profile_revision, 'items', r.items, 'updatedAt', r.updated_at,
        'migratedFrom', 'outreach_prospect_reviews')),
      null, 1, r.updated_at, r.updated_at
    from public.outreach_prospect_reviews r
    where r.clerk_user_id is not null
      and pg_column_size(r.items) < 100000
    on conflict (clerk_user_id, campaign_id, contact_id) do nothing;
  end if;

  if to_regclass('public.outreach_business_profiles') is not null and to_regclass('public.outreach_research_approvals') is not null then
    insert into public.outreach_research_approvals (clerk_user_id, campaign_id, contact_id, record, page, revision, created_at, updated_at)
    select
      b.clerk_user_id,
      'ohb_business',
      'b' || encode(sha256(convert_to(b.business_key, 'utf8')), 'hex'),
      jsonb_build_object('businessApproval', jsonb_build_object(
        'v', 1, 'businessKey', b.business_key, 'domain', coalesce(b.domain, ''), 'name', coalesce(b.name, ''),
        'addressKey', coalesce(b.address_key, ''), 'rev', b.rev, 'profileRevision', b.profile_revision,
        'facts', b.facts, 'seenIn', b.seen_in, 'updatedAt', b.updated_at,
        'migratedFrom', 'outreach_business_profiles')),
      null, 1, b.updated_at, b.updated_at
    from public.outreach_business_profiles b
    where b.clerk_user_id is not null
      and pg_column_size(b.facts) + pg_column_size(b.seen_in) < 100000
    on conflict (clerk_user_id, campaign_id, contact_id) do nothing;
  end if;
end
$$;

-- ROLLBACK of this file (removes only the copies it made; the old tables were never touched):
--   delete from public.outreach_research_approvals
--    where record->'approvalReview'->>'migratedFrom' = 'outreach_prospect_reviews'
--       or record->'businessApproval'->>'migratedFrom' = 'outreach_business_profiles';
-- (rows the apps updated since are kept: the apps replace the whole approvalReview/businessApproval key, which drops the migratedFrom marker.)
