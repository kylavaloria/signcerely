-- Transactions whose network fee the sponsor pays, so nobody can use it up.
-- One row per wallet-signed transaction. Called only by the app server.
create table public.sponsored_transactions (
  -- Hash of the transaction the person signed.
  tx_hash       text primary key check (tx_hash ~ '^[0-9a-f]{64}$'),
  kind          text not null check (kind in ('account', 'call')),
  chain_doc_id  text not null check (chain_doc_id ~ '^[0-9a-f]{64}$'),
  -- The invited person's spot in the document, starting at 0.
  slot          int not null check (slot between 0 and 19),
  wallet        text not null check (wallet ~ '^G[A-Z2-7]{55}$'),
  -- reserved: may be on its way. paid / failed: on the network, fee charged.
  -- released: never accepted by the network, so it doesn't count.
  status        text not null default 'reserved' check (status in ('reserved', 'paid', 'failed', 'released')),
  -- Hash of the transaction on the network (the fee bump, when there is one).
  sent_hash     text check (sent_hash ~ '^[0-9a-f]{64}$'),
  fee_stroops   bigint check (fee_stroops >= 0),
  created_at    timestamptz not null default now()
);
create index sponsored_transactions_doc_idx on public.sponsored_transactions (chain_doc_id) where status <> 'released';
create index sponsored_transactions_day_idx on public.sponsored_transactions (created_at) where status <> 'released';

alter table public.sponsored_transactions enable row level security;
revoke all on public.sponsored_transactions from anon, authenticated;

-- Count and reserve in one step. The lock makes simultaneous requests take
-- turns, so two of them can't both take the last place.
-- Returns reserved, already, document-limit or daily-limit.
create or replace function public.reserve_sponsorship(
  p_tx_hash text, p_kind text, p_chain_doc_id text, p_slot int, p_wallet text, p_document_limit int, p_daily_limit int
)
returns text
language plpgsql
set search_path = ''
as $$
declare
  -- Midnight in the Philippines.
  day_start constant timestamptz := date_trunc('day', now() at time zone 'Asia/Manila') at time zone 'Asia/Manila';
begin
  perform pg_advisory_xact_lock(hashtext('signcerely:reserve_sponsorship'));

  if exists (select 1 from public.sponsored_transactions where tx_hash = p_tx_hash and status <> 'released') then
    return 'already';
  end if;
  if (select count(*) from public.sponsored_transactions
      where chain_doc_id = p_chain_doc_id and status <> 'released') >= p_document_limit then
    return 'document-limit';
  end if;
  if (select count(*) from public.sponsored_transactions
      where created_at >= day_start and status <> 'released') >= p_daily_limit then
    return 'daily-limit';
  end if;

  insert into public.sponsored_transactions (tx_hash, kind, chain_doc_id, slot, wallet)
  values (p_tx_hash, p_kind, p_chain_doc_id, p_slot, p_wallet)
  on conflict (tx_hash) do update set status = 'reserved', created_at = clock_timestamp();
  return 'reserved';
end;
$$;

revoke all on function public.reserve_sponsorship(text, text, text, int, text, int, int) from public, anon, authenticated;
grant execute on function public.reserve_sponsorship(text, text, text, int, text, int, int) to service_role;
