import type { Transaction } from "@stellar/stellar-sdk";
import type { SponsorChain } from "./chain.ts";
import type { Reservation, SponsoredUse, SponsorLedger } from "./ledger.ts";
import type { SponsorSettings } from "./settings.ts";

export type LimitReason = "document-limit" | "daily-limit" | "low-balance";

/** Take a place for one sponsored transaction, or say why the sponsor can't pay right now. */
export async function takePlace(
  settings: SponsorSettings,
  chain: SponsorChain,
  ledger: SponsorLedger,
  use: SponsoredUse,
): Promise<Reservation | "low-balance"> {
  const sponsor = await chain.account(settings.key.publicKey);
  if (!sponsor || sponsor.spendable < settings.minBalance) return "low-balance";
  return ledger.reserve(use, settings);
}

export type Fallback =
  /** The wallet can send the transaction it already signed and pay the fee itself. */
  | { status: "pay-own-fee"; signedXdr: string; maxFee: bigint }
  | { status: "try-later"; message: string };

const TRY_LATER: Record<LimitReason, string> = {
  "document-limit": "This document has used all of its free transactions. Please try again later, or tell the person who sent it.",
  "daily-limit": "Free signing has reached its limit for today. Please try again tomorrow.",
  "low-balance": "Free signing is paused right now. Please try again later.",
};

/**
 * What a person can do when the sponsor can't pay. `tx` is the call they
 * signed, or null for an account creation, which only the sponsor can pay for.
 */
export async function fallback(chain: SponsorChain, reason: LimitReason, wallet: string, tx: Transaction | null): Promise<Fallback> {
  const maxFee = BigInt(tx?.fee ?? 0);
  const account = tx && (await chain.account(wallet));
  if (tx && account && account.spendable >= maxFee) return { status: "pay-own-fee", signedXdr: tx.toXDR(), maxFee };
  return { status: "try-later", message: TRY_LATER[reason] };
}
