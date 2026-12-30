import type { SupabaseClient } from "@supabase/supabase-js";
import type { Reservation, SponsorLedger } from "./ledger.ts";

type DbError = { code?: string; message?: string } | null;

function check(error: DbError): void {
  if (error) throw new Error(`The sponsor’s record couldn’t be saved (${error.code ?? "no code"}: ${error.message ?? "unknown"}).`);
}

/** Keeps count in the database (supabase/migrations/20261230000000_sponsored_transactions.sql). */
export function databaseLedger(db: SupabaseClient): SponsorLedger {
  return {
    async reserve(use, limits) {
      const { data, error } = await db.rpc("reserve_sponsorship", {
        p_tx_hash: use.txHash,
        p_kind: use.kind,
        p_chain_doc_id: use.docId,
        p_slot: use.slot,
        p_wallet: use.wallet,
        p_document_limit: limits.documentLimit,
        p_daily_limit: limits.dailyLimit,
      });
      check(error);
      return data as Reservation;
    },
    async record(txHash, { sentHash, fee, ok }) {
      const { error } = await db
        .from("sponsored_transactions")
        .update({ status: ok ? "paid" : "failed", sent_hash: sentHash, fee_stroops: fee.toString() })
        .eq("tx_hash", txHash);
      check(error);
    },
    async release(txHash) {
      // Only a place that is still waiting. A paid one always counts.
      const { error } = await db
        .from("sponsored_transactions")
        .update({ status: "released" })
        .eq("tx_hash", txHash)
        .eq("status", "reserved");
      check(error);
    },
  };
}
