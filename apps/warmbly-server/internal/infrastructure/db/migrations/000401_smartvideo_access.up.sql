-- SmartVideo paid access (local to this deployment, not upstream Warmbly; see
-- UPSTREAM.md). One row per Clerk user, rewritten on every Clerk exchange with
-- whether the verified session carried the `smartvideo_full_access` feature or
-- the Clerk user has public_metadata.legacy_access. The API refuses a user
-- whose newest row is not entitled or is older than SMARTVIDEO_ACCESS_MAX_AGE,
-- and background work stops for workspaces whose owner fails the same test.
-- user_id is empty for a refused person who never had an account here.
CREATE TABLE public.smartvideo_access (
    clerk_subject text PRIMARY KEY CHECK (char_length(clerk_subject) BETWEEN 1 AND 255),
    user_id uuid REFERENCES public.users(id) ON DELETE CASCADE,
    entitled boolean NOT NULL,
    checked_at timestamp with time zone NOT NULL DEFAULT now()
);

-- Every authenticated request reads the newest row for its user.
CREATE INDEX idx_smartvideo_access_user
    ON public.smartvideo_access (user_id, checked_at DESC)
    WHERE user_id IS NOT NULL;
