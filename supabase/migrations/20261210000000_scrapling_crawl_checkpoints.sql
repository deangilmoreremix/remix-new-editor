-- Crawl checkpoints for the Scrapling discovery worker on Beam.
--
-- The worker's job ids (job_xxxxxxxx) are not rows of personalization_discovery_jobs, whose two earlier
-- definitions disagree about its key and columns, so checkpoints get their own table. The worker writes one
-- row per job and reads it back when the same job id is posted again after a restart, so a resumed crawl skips
-- the pages it already visited.
--
-- Service role only: RLS is on and no policy is granted, so the table is unreachable from the browser.

create table if not exists public.scrapling_crawl_checkpoints (
  job_id      text primary key,
  website_url text not null default '',
  payload     jsonb not null,
  updated_at  timestamptz not null default now()
);

create index if not exists scrapling_crawl_checkpoints_updated_idx
  on public.scrapling_crawl_checkpoints (updated_at);

alter table public.scrapling_crawl_checkpoints enable row level security;

comment on table public.scrapling_crawl_checkpoints is
  'OpenHiggsBolt / SmartVideo GO - Scrapling Beam worker crawl checkpoints (visited pages, assets found so far). Service role only.';
