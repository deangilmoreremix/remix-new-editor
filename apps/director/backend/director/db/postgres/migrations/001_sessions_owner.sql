-- Director sessions belong to one user (the Clerk user id the Netlify gate signs for).
-- The backend runs this itself on its first database connection (director/db/postgres/initialize.py); this file is the
-- same statement for applying it by hand. Existing rows keep owner_id NULL: no request can match NULL, so sessions from
-- before this change are hidden from every user and kept (not deleted). Assign an owner by hand to give one back.
ALTER TABLE sessions ADD COLUMN IF NOT EXISTS owner_id TEXT;
CREATE INDEX IF NOT EXISTS idx_sessions_owner ON sessions (owner_id, updated_at);
