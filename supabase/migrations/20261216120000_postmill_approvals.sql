-- Postmill host approvals: durable, single-use, server-signed Publish Now approvals and paid-generation spend authorizations.
--
-- NOT APPLIED by the change that added it. Review, then apply with the normal migration process.
--
-- A row exists ONLY because a host server endpoint (netlify/functions/postmill-approvals.js, app/api/postmill/approvals/route.ts)
-- verified the signed-in Clerk user, recomputed the post hash / generation plan on the server, signed the document with
-- Ed25519 and stored it here. Redemption is one conditional UPDATE (used_at is null and expires_at > now()), so exactly one
-- caller wins. Only the service role touches this table; no client policy exists.
--
--   kind       'publish' (PublishApproval) | 'spend' (SpendAuthorization)
--   doc_hash   sha256 of the canonical document without its signature (identity of the exact document)
--   subject    postId (publish) or planHash (spend), for audit queries
--   doc        the document as issued (signature kept separately)
--
-- Rows are kept after use as the audit trail; expired rows can be pruned (see the comment at the bottom).

create table if not exists public.postmill_approvals (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('publish', 'spend')),
  doc_hash text not null check (doc_hash ~ '^[0-9a-f]{64}$'),
  clerk_user_id text not null check (char_length(clerk_user_id) between 1 and 200),
  subject text not null check (char_length(subject) between 1 and 200),
  doc jsonb not null,
  signature text not null check (char_length(signature) between 16 and 200),
  issued_at timestamptz not null,
  expires_at timestamptz not null,
  used_at timestamptz,
  used_by text check (used_by is null or char_length(used_by) <= 80),
  created_at timestamptz not null default now(),
  constraint postmill_approvals_window check (expires_at > issued_at),
  constraint postmill_approvals_unique_doc unique (kind, doc_hash)
);

create index if not exists postmill_approvals_user_idx on public.postmill_approvals (clerk_user_id, created_at desc);
create index if not exists postmill_approvals_expiry_idx on public.postmill_approvals (expires_at) where used_at is null;

alter table public.postmill_approvals enable row level security;
revoke all on public.postmill_approvals from public, anon, authenticated;

-- Optional retention (run from a scheduled job, not here):
--   delete from public.postmill_approvals where expires_at < now() - interval '90 days';
