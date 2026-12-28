-- ===========================================================================
-- landing_page_slugs.sql — custom link names for Video Pages (VP-105), remix side
--
-- /p/<name> resolves to the page that claimed <name>. The owner types the name in the editor (stored in config.publish.slug);
-- the server function (netlify/functions/landing-pages-server.js, action "save") claims it by writing it to this column in the
-- SAME statement that saves the page, and the unique index below makes the claim atomic: two owners can never hold one name.
--
--   landing_pages.slug              nullable, lowercase, 3-60 chars, letters/digits/single hyphens
--   landing_pages_slug_lower_uniq   UNIQUE on lower(slug)  (case-insensitive; NULLs ignored)
--   landing_pages_slug_idx          lookup index for /p/<name>
--   landing_pages_slug_format       the shape the app enforces (validateSlug), re-checked by the database
--   landing_pages_slug_not_reserved the same reserved words as RESERVED_SLUGS in src/lib/landingPages/enhance/publishing.js
--                                   (a unit test compares the two lists)
--
-- Additive and idempotent (safe to run twice). RLS is untouched: the existing policies cover the new column.
-- NOT APPLIED by this change. Until it is applied the app keeps working: names stay saved in config only and every page opens by id.
--
-- ROLLBACK (manual, safe: pages keep working by id; names remain in config.publish.slug):
--   drop index if exists public.landing_pages_slug_idx;
--   drop index if exists public.landing_pages_slug_lower_uniq;
--   alter table public.landing_pages drop constraint if exists landing_pages_slug_not_reserved;
--   alter table public.landing_pages drop constraint if exists landing_pages_slug_format;
--   alter table public.landing_pages drop column if exists slug;
-- ===========================================================================

alter table public.landing_pages add column if not exists slug text;

alter table public.landing_pages drop constraint if exists landing_pages_slug_format;
alter table public.landing_pages add constraint landing_pages_slug_format
  check (slug is null or (char_length(slug) between 3 and 60 and slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'));

alter table public.landing_pages drop constraint if exists landing_pages_slug_not_reserved;
alter table public.landing_pages add constraint landing_pages_slug_not_reserved
  check (slug is null or slug <> all (array['api', 'admin', 'studio', 'p', 'sign-in', 'sign-up', 'login', 'logout', 'dashboard', 'pricing', 'academy', 'static', 'assets', 'public', 'new', 'edit', 'embed', 'preview', 'www', 'app', 'help', 'support', 'null', 'undefined', 'account', 'actions', 'agents', 'assistant', 'demo', 'env-error', 'forgot-password', 'go-ai-viral', 'how-to-create', 'personalization-demo', 'reseller', 'vfx', 'vidbee', 'workflow', 'animate', 'asset', 'brand', 'brand-studio', 'campaign', 'photo-studio', 'caption-looks', 'deep-dives', 'demos', 'fonts', 'landing', 'landing-art', 'layers-demo', 'lottie', 'media', 'mediapipe', 'motion-studio', 'thumbnails', 'vfx-effects', 'vfx-thumbs', 'vsl', 'zackd', 'hyperframes', 'occ-templates', 'sound-effects', 'thumbnail-fonts', 'signed-out', 'email-warmup', 'sitemap', 'robots', 'favicon', 'manifest', 'studios', 'studio-guides', 'video-outreach-app', 'white-label', 'notifications', 'smartwarmupai-app', 'smartwarmupai-help', 'smartsocial', 'smartsocial-demo', 'social', 'smartsales-ort', 'social-preview']));

-- Backfill BEFORE the unique index so a duplicate request cannot make the migration fail: only names asked for by exactly one page.
with wanted as (
  select id, lower(config #>> '{publish,slug}') as want
  from public.landing_pages
  where slug is null
    and jsonb_typeof(config #> '{publish,slug}') = 'string'
    and lower(config #>> '{publish,slug}') ~ '^[a-z0-9]+(-[a-z0-9]+)*$'
    and char_length(config #>> '{publish,slug}') between 3 and 60
), single as (
  select want from wanted group by want having count(*) = 1
)
update public.landing_pages p
   set slug = w.want
  from wanted w
 where p.id = w.id
   and w.want in (select want from single)
   and not exists (select 1 from public.landing_pages o where lower(o.slug) = w.want)
   and not exists (select 1 from public.landing_pages o where lower(o.id) = w.want)
   and w.want <> all (array['api', 'admin', 'studio', 'p', 'sign-in', 'sign-up', 'login', 'logout', 'dashboard', 'pricing', 'academy', 'static', 'assets', 'public', 'new', 'edit', 'embed', 'preview', 'www', 'app', 'help', 'support', 'null', 'undefined', 'account', 'actions', 'agents', 'assistant', 'demo', 'env-error', 'forgot-password', 'go-ai-viral', 'how-to-create', 'personalization-demo', 'reseller', 'vfx', 'vidbee', 'workflow', 'animate', 'asset', 'brand', 'brand-studio', 'campaign', 'photo-studio', 'caption-looks', 'deep-dives', 'demos', 'fonts', 'landing', 'landing-art', 'layers-demo', 'lottie', 'media', 'mediapipe', 'motion-studio', 'thumbnails', 'vfx-effects', 'vfx-thumbs', 'vsl', 'zackd', 'hyperframes', 'occ-templates', 'sound-effects', 'thumbnail-fonts', 'signed-out', 'email-warmup', 'sitemap', 'robots', 'favicon', 'manifest', 'studios', 'studio-guides', 'video-outreach-app', 'white-label', 'notifications', 'smartwarmupai-app', 'smartwarmupai-help', 'smartsocial', 'smartsocial-demo', 'social', 'smartsales-ort', 'social-preview']);

create unique index if not exists landing_pages_slug_lower_uniq on public.landing_pages (lower(slug)) where slug is not null;
create index if not exists landing_pages_slug_idx on public.landing_pages (slug) where slug is not null;
