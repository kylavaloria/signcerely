import { FeeBumpTransaction, Keypair, TransactionBuilder, type Transaction } from "@stellar/stellar-sdk";
import { SponsorRejected } from "./rejected.ts";
import type { SponsorSettings } from "./settings.ts";

/** Checks that every wallet-signed transaction goes through, whatever it does. */

/** Longest time a transaction may stay valid, in seconds. The app itself uses 5 to 30 minutes. */
const MAX_VALID_FOR = 60 * 60;

/** Read a transaction. Null when it is already wrapped in a fee bump, which nobody but the sponsor should do. */
export function readTransaction(settings: SponsorSettings, signedXdr: string): Transaction | null {
  try {
    const tx = TransactionBuilder.fromXDR(signedXdr, settings.networkPassphrase);
    return tx instanceof FeeBumpTransaction ? null : tx;
  } catch {
    throw new SponsorRejected("unreadable", "The transaction couldn’t be read.");
  }
}

export function checkExpiry(tx: Transaction, now: Date): void {
  const expires = Number(tx.timeBounds?.maxTime ?? 0);
  const left = expires - now.getTime() / 1000;
  if (!expires || left <= 0 || left > MAX_VALID_FOR) {
    throw new SponsorRejected("expired", "This transaction has expired or has no valid expiry. Please try again.");
  }
}

/**
 * The wallet must have signed exactly this transaction for our network. The
 * transaction doesn't carry the network's name, but the signed hash does, so a
 * transaction for another network fails here too.
 */
export function checkSignature(tx: Transaction, wallet: string): void {
  const [signature] = tx.signatures;
  let valid = false;
  try {
    valid = tx.signatures.length === 1 && Keypair.fromPublicKey(wallet).verify(tx.hash(), signature.signature.toBytes());
  } catch {
    // A malformed signature is just an invalid one.
  }
  if (!valid) throw new SponsorRejected("bad-signature", "The wallet’s signature isn’t valid for this transaction.");
}
