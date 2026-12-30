import type { Transaction } from "@stellar/stellar-sdk";
import type { SponsorChain } from "./chain.ts";

export type AccountResult =
  | { status: "created"; hash: string; fee: bigint }
  /** Someone else's request created it first. `payment` is set when this try still cost a fee. */
  | { status: "exists"; payment?: { hash: string; fee: bigint } }
  | { status: "try-again"; message: string };

const TRY_AGAIN = "Many people are joining right now. Please try again in a moment.";

/**
 * Send an account creation the sponsor signed. Two creations from the same
 * source account carry the same sequence number, so the network accepts one
 * and refuses the other without a fee. The refused person just tries again.
 */
export async function sendAccount(chain: SponsorChain, tx: Transaction, wallet: string): Promise<AccountResult> {
  const sent = await chain.submit(tx);
  if (sent.status === "confirmed") return { status: "created", hash: sent.hash, fee: sent.fee };
  // Whatever went wrong, the person can go on if the account is there now.
  if (await chain.account(wallet)) {
    return sent.status === "failed" ? { status: "exists", payment: { hash: sent.hash, fee: sent.fee } } : { status: "exists" };
  }
  if (sent.status === "failed") throw new Error(`Account creation ${sent.hash} failed on the network.`);
  return { status: "try-again", message: TRY_AGAIN };
}
