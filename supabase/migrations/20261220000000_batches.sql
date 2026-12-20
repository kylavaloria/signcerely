-- Bulk send: several documents with the same signers, sent together.
-- Each document is still its own on-chain record; a batch only groups them
-- so the sender sets things up once and each signer gets one email.

create table public.batches (
  id             uuid primary key default gen_random_uuid(),
  sender_wallet  text not null references public.profiles (wallet_address),
  title          text not null check (char_length(title) between 1 and 200),
  created_at     timestamptz not null default now(),
  sent_at        timestamptz
);
create index batches_sender_idx on public.batches (sender_wallet, created_at desc);

alter table public.documents
  add column batch_id uuid references public.batches (id) on delete set null;
create index documents_batch_idx on public.documents (batch_id) where batch_id is not null;

-- One signing-queue link per signer per batch. Works like a slot's invite key:
-- the secret half is in the emailed link, only the public half is checked.
create table public.batch_invites (
  id                 uuid primary key default gen_random_uuid(),
  batch_id           uuid not null references public.batches (id) on delete cascade,
  invited_name       text not null check (char_length(invited_name) between 1 and 120),
  invited_email      text not null,
  invite_public_key  text not null unique check (invite_public_key ~ '^[0-9a-f]{64}$'),
  invite_secret_enc  text not null,
  emailed_at         timestamptz,
  created_at         timestamptz not null default now()
);
create unique index batch_invites_batch_email_uidx on public.batch_invites (batch_id, lower(invited_email));

alter table public.batches enable row level security;
alter table public.batch_invites enable row level security;
revoke all on public.batches from anon, authenticated;
revoke all on public.batch_invites from anon, authenticated;
