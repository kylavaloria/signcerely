import { Keypair, StrKey } from "@stellar/stellar-sdk";
import type { SponsorChain } from "./chain.ts";
import { SponsorRejected } from "./rejected.ts";

export type InviteClaim = { docId: string; slot: number; wallet: string; inviteProof: Uint8Array };

/**
 * Check that this wallet was invited to this spot of a document still waiting. The proof is a signature by
 * the spot's invite key over a message that names the wallet, so a proof copied
 * from someone else, another spot or another document doesn't match.
 */
export async function checkInvite(chain: SponsorChain, claim: InviteClaim): Promise<void> {
  const notInvited = () => new SponsorRejected("not-invited", "This wallet’s invite doesn’t match the document.");
  const document = await chain.document(claim.docId);
  const key = document?.inviteKeys[claim.slot];
  if (!key) throw notInvited();
  if (!document.pending) throw new SponsorRejected("would-fail", "This document is no longer waiting for signatures.");
  const message = await chain.inviteMessage(claim.docId, claim.slot, claim.wallet);
  let valid = false;
  try {
    valid = Keypair.fromPublicKey(StrKey.encodeEd25519PublicKey(key)).verify(message, claim.inviteProof);
  } catch {
    // A malformed proof is just an invalid one.
  }
  if (!valid) throw notInvited();
}
