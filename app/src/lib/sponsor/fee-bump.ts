import { BASE_FEE, TransactionBuilder, type FeeBumpTransaction, type Transaction } from "@stellar/stellar-sdk";
import { stroopsToXlm } from "./amounts.ts";
import { SponsorRejected } from "./rejected.ts";
import type { SponsorSettings } from "./settings.ts";

/** What a contract call offers for its place in the ledger, on top of its resource fee. */
function inclusionFee(tx: Transaction): bigint {
  const envelope = tx.toEnvelope();
  const ext = envelope.type === "envelopeTypeTx" ? envelope.value.tx.ext : null;
  if (ext?.type !== "sorobanData") throw new SponsorRejected("would-fail", "The transaction wasn’t prepared for the network.");
  const offered = BigInt(tx.fee) - ext.sorobanData.resourceFee;
  return offered > BigInt(BASE_FEE) ? offered : BigInt(BASE_FEE);
}

/**
 * Wrap a wallet-signed transaction so the sponsor pays its fee. The transaction
 * inside stays exactly as the wallet signed it. Not signed by the sponsor yet.
 */
export function wrapWithSponsor(settings: SponsorSettings, tx: Transaction): FeeBumpTransaction {
  const wrapped = TransactionBuilder.buildFeeBumpTransaction(
    settings.key.publicKey,
    inclusionFee(tx).toString(),
    tx,
    settings.networkPassphrase,
  );
  if (BigInt(wrapped.fee) > settings.maxFee) {
    throw new SponsorRejected("fee-too-high", `The network fee is above the limit of ${stroopsToXlm(settings.maxFee)} XLM.`);
  }
  return wrapped;
}
