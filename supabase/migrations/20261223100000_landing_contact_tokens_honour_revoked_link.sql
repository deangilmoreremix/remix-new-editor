-- Revoked personal links (owner-only revoke/restore via netlify/functions/landing-pages-server.js sets
-- landing_page_contacts.fields.linkRevoked = true). The public token RPC must then return nothing, so a revoked link shows the
-- generic page. NOT APPLIED automatically. Reversible: re-run the body of 20261216090000_landing_page_schedule_expiry.sql's
-- landing_page_contact_tokens definition (the same function without the linkRevoked condition).
create or replace function public.landing_page_contact_tokens(page_id text, contact_id text)
returns jsonb
language sql
stable security definer
set search_path to ''
as $function$
  select coalesce(
    jsonb_object_agg(kv.key, kv.value) filter (
      where kv.key in (
        'firstname', 'lastname', 'company', 'companylogo', 'role', 'city', 'custom1', 'custom2', 'custom3',
        'website', 'phone', 'offer', 'cta', 'industry', 'accent', 'image', 'video'
      )
    ),
    '{}'::jsonb
  )
    from public.landing_page_contacts c
    join public.landing_pages p on p.id = c.page_id and public.landing_page_is_live(p.published, p.go_live_at, p.expires_at)
    cross join lateral jsonb_each(c.fields) as kv
   where c.id = landing_page_contact_tokens.contact_id
     and c.page_id = landing_page_contact_tokens.page_id
     and coalesce(c.fields ->> 'linkRevoked', 'false') <> 'true';
$function$;
