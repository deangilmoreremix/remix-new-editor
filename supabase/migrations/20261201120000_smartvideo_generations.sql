-- "Videos you already made", kept per signed-in account.
--
-- Every AI result (saveGeneration in src/lib/generationHistory.js) was only kept in the browser's localStorage. The
-- cloud copy never worked: the generation-history edge function needs a JWT the app never sent, and the
-- generation_history table it writes to does not exist in this project. So the list in the Video Pages picker and the
-- Library was per-browser: empty on another device, and shown to whoever used that browser next.
--
-- One row per result, owned by the verified Clerk `sub` (the same identity model as published_videos). The app writes
-- and reads it with the caller's own Supabase token; RLS keeps each account to its own rows.

create table if not exists public.smartvideo_generations (
  id uuid primary key default gen_random_uuid(),
  clerk_user_id text not null default (auth.jwt() ->> 'sub'),
  studio text not null default 'image' check (char_length(studio) <= 40),
  type text not null default 'image' check (type in ('image', 'video', 'audio')),
  url text not null check (url ~ '^https://' and char_length(url) <= 2048),
  thumbnail_url text check (thumbnail_url is null or char_length(thumbnail_url) <= 2048),
  prompt text not null default '' check (char_length(prompt) <= 4000),
  model text not null default '' check (char_length(model) <= 200),
  parameters jsonb not null default '{}'::jsonb check (pg_column_size(parameters) < 65536),
  created_at timestamptz not null default now(),
  constraint smartvideo_generations_owner_url unique (clerk_user_id, url)
);

create index if not exists smartvideo_generations_owner_idx
  on public.smartvideo_generations (clerk_user_id, created_at desc);

alter table public.smartvideo_generations enable row level security;

drop policy if exists "Owners read own generations" on public.smartvideo_generations;
drop policy if exists "Owners insert own generations" on public.smartvideo_generations;
drop policy if exists "Owners delete own generations" on public.smartvideo_generations;

create policy "Owners read own generations"
  on public.smartvideo_generations for select to authenticated
  using ((select auth.jwt() ->> 'sub') = clerk_user_id);

create policy "Owners insert own generations"
  on public.smartvideo_generations for insert to authenticated
  with check ((select auth.jwt() ->> 'sub') = clerk_user_id);

create policy "Owners delete own generations"
  on public.smartvideo_generations for delete to authenticated
  using ((select auth.jwt() ->> 'sub') = clerk_user_id);

revoke all on public.smartvideo_generations from anon;
grant select, insert, delete on public.smartvideo_generations to authenticated;
