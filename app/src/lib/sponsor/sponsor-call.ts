import type { FeeBumpTransaction } from "@stellar/stellar-sdk";
import type { SponsorChain } from "./chain.ts";
import { wrapWithSponsor } from "./fee-bump.ts";
import { checkInvite } from "./invite.ts";
import type { SponsorSettings } from "./settings.ts";
import { readSignedCall, type SignedCall } from "./signed-call.ts";
import { checkSimulation } from "./simulation.ts";

/**
 * Run every check on a wallet-signed call, then wrap it and sign it as the
 * sponsor. Checks that need no network come first. Throws SponsorRejected when
 * one fails. It doesn't send anything.
 */
export async function sponsorCall(
  settings: SponsorSettings,
  chain: SponsorChain,
  signedXdr: string,
  now = new Date(),
): Promise<{ call: SignedCall; tx: FeeBumpTransaction }> {
  const call = readSignedCall(settings, signedXdr, now);
  const tx = wrapWithSponsor(settings, call.tx);
  await checkInvite(chain, call);
  await checkSimulation(chain, call.tx);
  settings.key.sign(tx);
  return { call, tx };
}
