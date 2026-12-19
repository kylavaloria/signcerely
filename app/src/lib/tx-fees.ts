import "server-only";
import { db } from "./supabase";
import type { Submitted } from "./stellar/contract";

/**
 * Save the fee a confirmed transaction was charged, for the admin metrics.
 * Best effort: a failure here never affects the signing flow.
 */
export async function recordFee(sub: Submitted): Promise<void> {
  if (sub.feeStroops === undefined) return;
  try {
    const { error } = await db()
      .from("tx_fees")
      .upsert({ tx_hash: sub.hash, fee_stroops: sub.feeStroops, ledger: sub.ledger }, { onConflict: "tx_hash", ignoreDuplicates: true });
    if (error) console.error("recordFee failed", error.message);
  } catch (e) {
    console.error("recordFee failed", e);
  }
}
