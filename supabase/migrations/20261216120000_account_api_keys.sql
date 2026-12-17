-- =====================================================================
-- account_api_keys: the provider API keys a person enters in the "API keys"
-- windows (MuAPI, OpenAI, VideoDB, Pexels, Pixabay), saved against their
-- account so they survive sign-out / sign-in and follow them across
-- browsers and devices until they remove them.
--
-- Same protection as social_publish_credentials: the value is AES-256-GCM
-- ciphertext written by the Netlify function (bound to the owner and the
-- provider), and the table has RLS on with NO policy and no client grants,
-- so a browser can never read it with the anon / authenticated roles. Only
-- the service role (the Netlify function, after it verified the Clerk
-- session) touches it.
-- Idempotent: safe to re-apply.
-- =====================================================================

create table if not exists public.account_api_keys (
  clerk_user_id  text        not null,
  provider       text        not null check (provider in ('muapi', 'openai', 'videodb', 'pexels', 'pixabay')),
  key_ciphertext text        not null check (char_length(key_ciphertext) between 1 and 4096),
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  primary key (clerk_user_id, provider)
);

alter table public.account_api_keys enable row level security;
revoke all on public.account_api_keys from public, anon, authenticated;
-- The live project has revoked default privileges for new tables, so the server role is granted explicitly.
grant select, insert, update, delete on public.account_api_keys to service_role;
