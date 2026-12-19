import "server-only";
import { publicEnv } from "./env";
import { parseWallets, uniqueTxs, type MetricsInput } from "./metrics";
import { db, dbError } from "./supabase";

const PAGE = 1000;
/** At most this many missing fees are looked up per page view. */
const BACKFILL_LIMIT = 40;

/** Wallets allowed to open /admin/metrics (ADMIN_WALLETS). */
export function isAdmin(wallet: string): boolean {
  return parseWallets(process.env.ADMIN_WALLETS).has(wallet);
}

/** The builder's own test wallets to leave out (METRICS_TEST_WALLETS). */
export function testWallets(): Set<string> {
  return parseWallets(process.env.METRICS_TEST_WALLETS);
}

/** Day 1 of the sprint, YYYY-MM-DD in Philippine time (METRICS_SPRINT_START). */
export function sprintStart(): string | null {
  return process.env.METRICS_SPRINT_START?.trim() || null;
}

/** Read every row of a query, past PostgREST's 1,000-row limit. */
async function readAll<T>(query: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: { message?: string; code?: string } | null }>): Promise<T[]> {
  const rows: T[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await query(from, from + PAGE - 1);
    if (error) throw dbError(error);
    rows.push(...(data ?? []));
    if (!data || data.length < PAGE) return rows;
  }
}

export async function loadMetricsInput(): Promise<MetricsInput> {
  const [profiles, completedDocs, txEvents, feeRows] = await Promise.all([
    readAll((a, b) => db().from("profiles").select("wallet_address, created_at").order("created_at").range(a, b)),
    readAll((a, b) =>
      db().from("documents").select("sender_wallet, completed_at").eq("status", "completed").not("completed_at", "is", null).order("completed_at").range(a, b),
    ),
    readAll((a, b) => db().from("document_events").select("tx_hash, actor_wallet, created_at, kind").not("tx_hash", "is", null).order("id").range(a, b)),
    readAll<{ tx_hash: string; fee_stroops: number }>((a, b) => db().from("tx_fees").select("tx_hash, fee_stroops").order("tx_hash").range(a, b)),
  ]);
  const fees = new Map(feeRows.map((r) => [r.tx_hash, Number(r.fee_stroops)]));
  return {
    profiles: profiles as MetricsInput["profiles"],
    completedDocs: completedDocs as MetricsInput["completedDocs"],
    txEvents: txEvents as MetricsInput["txEvents"],
    fees,
  };
}

function horizonUrl(): string | null {
  if (process.env.STELLAR_HORIZON_URL) return process.env.STELLAR_HORIZON_URL.replace(/\/$/, "");
  if (publicEnv.network === "testnet") return "https://horizon-testnet.stellar.org";
  if (publicEnv.network === "mainnet") return "https://horizon.stellar.org";
  return null;
}

/**
 * Look up fees for older transactions that were confirmed before fees were
 * saved. Fills `input.fees` and stores what it finds. Returns how many
 * transactions still have no known fee.
 */
export async function backfillFees(input: MetricsInput): Promise<number> {
  const base = horizonUrl();
  const missing = uniqueTxs(input.txEvents)
    .map((t) => t.hash)
    .filter((hash) => !input.fees.has(hash));
  if (!base || missing.length === 0) return missing.length;

  const found: { tx_hash: string; fee_stroops: number; ledger: number | null }[] = [];
  await Promise.all(
    missing.slice(0, BACKFILL_LIMIT).map(async (hash) => {
      try {
        const res = await fetch(`${base}/transactions/${hash}`, { cache: "no-store", signal: AbortSignal.timeout(5000) });
        if (!res.ok) return;
        const body = (await res.json()) as { fee_charged?: string | number; ledger?: number };
        const fee = Number(body.fee_charged);
        if (Number.isFinite(fee) && fee >= 0) found.push({ tx_hash: hash, fee_stroops: fee, ledger: body.ledger ?? null });
      } catch {
        // Unreachable or pruned: leave it unknown.
      }
    }),
  );
  if (found.length) {
    for (const f of found) input.fees.set(f.tx_hash, f.fee_stroops);
    const { error } = await db().from("tx_fees").upsert(found, { onConflict: "tx_hash", ignoreDuplicates: true });
    if (error) console.error("backfillFees save failed", error.message);
  }
  return missing.length - found.length;
}
