-- ─────────────────────────────────────────────────────────────────────────────
-- CineGen Studio — projects, Elements library and media storage
--
-- SHARED DATABASE CONTEXT
-- This Supabase project is shared by several applications. Everything here is
-- NEW and prefixed `cinegen_`: two new tables and one new storage bucket. No
-- existing table, bucket, policy or row is altered.
--
-- WHY
-- CineGen Studio (apps/cinegen) runs entirely in the browser on the existing
-- stack. Its project files, Elements library and media, which the upstream
-- CineGen app keeps on its own server's disk, live here instead.
--
-- IDENTITY MODEL
-- Requests carry the Supabase-compatible JWT minted by
-- netlify/functions/supabase-token.js (`sub` = verified Clerk user id). Every
-- policy requires that verified identity: CineGen has no anonymous access.
--
-- MEDIA VISIBILITY
-- The `cinegen-media` bucket is PUBLIC READ by design. CineGen stores media
-- URLs inside project state and hands them to cloud AI providers (fal, kie,
-- Topview, ElevenLabs...), which download them directly; expiring signed URLs
-- would break saved projects and those provider calls. Object paths are
-- `<clerk user id>/<random uuid>/<file name>`, so URLs are unguessable, and
-- every write (insert/update/delete) is limited to the caller's own folder.
-- This matches the existing public-read `uploads` bucket.
--
-- IDEMPOTENT: CREATE ... IF NOT EXISTS, ON CONFLICT DO NOTHING, and
-- DROP POLICY IF EXISTS + CREATE POLICY.
-- ─────────────────────────────────────────────────────────────────────────────

-- ══ Projects ════════════════════════════════════════════════════════════════
-- `state` holds the whole CineGen project document (timelines, assets,
-- workflow spaces, Director, elements...). The summary columns back the
-- project list without loading every document.
CREATE TABLE IF NOT EXISTS public.cinegen_projects (
  id            uuid PRIMARY KEY,
  owner_id      text NOT NULL DEFAULT (auth.jwt() ->> 'sub'),
  name          text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 100),
  state         jsonb NOT NULL,
  asset_count   integer NOT NULL DEFAULT 0,
  element_count integer NOT NULL DEFAULT 0,
  thumbnail     text,
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_cinegen_projects_owner_updated
  ON public.cinegen_projects (owner_id, updated_at DESC);

ALTER TABLE public.cinegen_projects ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS cinegen_projects_owner_select ON public.cinegen_projects;
CREATE POLICY cinegen_projects_owner_select ON public.cinegen_projects
  FOR SELECT TO authenticated
  USING (owner_id = auth.jwt() ->> 'sub');

DROP POLICY IF EXISTS cinegen_projects_owner_insert ON public.cinegen_projects;
CREATE POLICY cinegen_projects_owner_insert ON public.cinegen_projects
  FOR INSERT TO authenticated
  WITH CHECK (auth.jwt() ->> 'sub' IS NOT NULL AND owner_id = auth.jwt() ->> 'sub');

DROP POLICY IF EXISTS cinegen_projects_owner_update ON public.cinegen_projects;
CREATE POLICY cinegen_projects_owner_update ON public.cinegen_projects
  FOR UPDATE TO authenticated
  USING (owner_id = auth.jwt() ->> 'sub')
  WITH CHECK (owner_id = auth.jwt() ->> 'sub');

DROP POLICY IF EXISTS cinegen_projects_owner_delete ON public.cinegen_projects;
CREATE POLICY cinegen_projects_owner_delete ON public.cinegen_projects
  FOR DELETE TO authenticated
  USING (owner_id = auth.jwt() ->> 'sub');

-- ══ Elements library (one per user) ═════════════════════════════════════════
CREATE TABLE IF NOT EXISTS public.cinegen_elements_libraries (
  owner_id   text PRIMARY KEY DEFAULT (auth.jwt() ->> 'sub'),
  library    jsonb NOT NULL DEFAULT '{"version":1,"folders":[],"elements":[]}'::jsonb,
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.cinegen_elements_libraries ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS cinegen_elements_libraries_owner_all ON public.cinegen_elements_libraries;
CREATE POLICY cinegen_elements_libraries_owner_all ON public.cinegen_elements_libraries
  FOR ALL TO authenticated
  USING (owner_id = auth.jwt() ->> 'sub')
  WITH CHECK (auth.jwt() ->> 'sub' IS NOT NULL AND owner_id = auth.jwt() ->> 'sub');

-- ══ Media bucket ════════════════════════════════════════════════════════════
INSERT INTO storage.buckets (id, name, public)
VALUES ('cinegen-media', 'cinegen-media', true)
ON CONFLICT (id) DO NOTHING;

DROP POLICY IF EXISTS cinegen_media_owner_insert ON storage.objects;
CREATE POLICY cinegen_media_owner_insert ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'cinegen-media'
    AND auth.jwt() ->> 'sub' IS NOT NULL
    AND (storage.foldername(name))[1] = auth.jwt() ->> 'sub'
  );

DROP POLICY IF EXISTS cinegen_media_owner_update ON storage.objects;
CREATE POLICY cinegen_media_owner_update ON storage.objects
  FOR UPDATE TO authenticated
  USING (bucket_id = 'cinegen-media' AND (storage.foldername(name))[1] = auth.jwt() ->> 'sub')
  WITH CHECK (bucket_id = 'cinegen-media' AND (storage.foldername(name))[1] = auth.jwt() ->> 'sub');

DROP POLICY IF EXISTS cinegen_media_owner_delete ON storage.objects;
CREATE POLICY cinegen_media_owner_delete ON storage.objects
  FOR DELETE TO authenticated
  USING (bucket_id = 'cinegen-media' AND (storage.foldername(name))[1] = auth.jwt() ->> 'sub');

-- Listing/reading through the API is also limited to the owner. Public object
-- URLs (/storage/v1/object/public/cinegen-media/...) are served for the
-- public bucket without consulting this policy.
DROP POLICY IF EXISTS cinegen_media_owner_select ON storage.objects;
CREATE POLICY cinegen_media_owner_select ON storage.objects
  FOR SELECT TO authenticated
  USING (bucket_id = 'cinegen-media' AND (storage.foldername(name))[1] = auth.jwt() ->> 'sub');
