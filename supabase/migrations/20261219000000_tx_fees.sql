-- Network fee actually charged for each Stellar transaction the app submits.
-- Filled when a transaction is confirmed, and backfilled from Horizon for
-- older hashes when the admin metrics page is opened.
create table public.tx_fees (
  tx_hash      text primary key check (tx_hash ~ '^[0-9a-f]{64}$'),
  fee_stroops  bigint not null check (fee_stroops >= 0),
  ledger       int,
  created_at   timestamptz not null default now()
);

alter table public.tx_fees enable row level security;
revoke all on public.tx_fees from anon, authenticated;
