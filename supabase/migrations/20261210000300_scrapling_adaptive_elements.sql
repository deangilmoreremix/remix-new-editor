-- Remembered page elements for the Scrapling discovery worker (adaptive tracking).
--
-- When a business redesigns its site and a selector the worker relied on (the opening-hours block)
-- stops matching, Scrapling can find the element again from what it looked like last time. This table holds
-- that "what it looked like", one row per (website, name). Rows older than 90 days are ignored and pruned.
--
-- Service role only: RLS is on and no policy is granted, so the table is unreachable from the browser.

create table if not exists public.scrapling_adaptive_elements (
  host         text        not null,
  identifier   text        not null,
  element_data jsonb       not null,
  updated_at   timestamptz not null default now(),
  primary key (host, identifier),
  constraint scrapling_adaptive_elements_size check (pg_column_size(element_data) <= 20000),
  constraint scrapling_adaptive_elements_names check (length(host) <= 253 and length(identifier) <= 64)
);

create index if not exists scrapling_adaptive_elements_updated_idx
  on public.scrapling_adaptive_elements (updated_at);

alter table public.scrapling_adaptive_elements enable row level security;

comment on table public.scrapling_adaptive_elements is
  'OpenHiggsBolt / SmartVideo GO - Scrapling Beam worker remembered page elements (adaptive tracking). Service role only.';
