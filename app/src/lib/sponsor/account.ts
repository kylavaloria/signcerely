import { Account, BASE_FEE, Operation, TransactionBuilder, type Transaction } from "@stellar/stellar-sdk";
import type { SponsorChain } from "./chain.ts";
import { checkInvite, type InviteClaim } from "./invite.ts";
import type { SponsorKey } from "./key.ts";
import { SponsorRejected } from "./rejected.ts";
import type { SponsorSettings } from "./settings.ts";
import { sequenceAfter } from "../stellar/contract.ts";
import { checkExpiry, checkSignature, readTransaction } from "./signed-tx.ts";

/** How long the person has to approve it in their wallet, in seconds. */
const VALID_FOR = 300;

type Validity = { minTime: string | number; maxTime: string | number };

/**
 * The one transaction that creates an invited person's account with 0 XLM. The
 * sponsor locks the 1 XLM reserve, so the person has to agree by signing too.
 *
 * `source` sends the transaction and pays its small fee. It can be a different
 * account from the sponsor, so many people can join at the same time without
 * waiting for one account's sequence number.
 */
function buildCreation(settings: SponsorSettings, wallet: string, source: string, sequence: string, timebounds: Validity) {
  const sponsor = settings.key.publicKey;
  return new TransactionBuilder(new Account(source, sequence), {
    fee: BASE_FEE,
    networkPassphrase: settings.networkPassphrase,
    timebounds,
  })
    .addOperation(Operation.beginSponsoringFutureReserves({ source: sponsor, sponsoredId: wallet }))
    .addOperation(Operation.createAccount({ source: sponsor, destination: wallet, startingBalance: "0" }))
    .addOperation(Operation.endSponsoringFutureReserves({ source: wallet }))
    .build();
}

/** The unsigned account creation for the person's wallet to sign, or null when the wallet already has an account. */
export async function prepareAccount(
  settings: SponsorSettings,
  chain: SponsorChain,
  claim: InviteClaim,
  source: SponsorKey = settings.key,
  now = new Date(),
): Promise<Transaction | null> {
  await checkInvite(chain, claim);
  if (await chain.account(claim.wallet)) return null;
  const account = await chain.account(source.publicKey);
  if (!account) throw new Error("The account that sends the transaction isn’t on the network.");
  const maxTime = Math.floor(now.getTime() / 1000) + VALID_FOR;
  return buildCreation(settings, claim.wallet, source.publicKey, account.sequence, { minTime: 0, maxTime });
}

/**
 * Check the creation the person signed, then sign it as the sponsor. Building
 * it again and comparing the hash catches any change at all: another operation,
 * another wallet, a starting balance, a higher fee. Null when the wallet got an
 * account in the meantime. It doesn't send anything.
 */
export async function signAccount(
  settings: SponsorSettings,
  chain: SponsorChain,
  signedXdr: string,
  claim: InviteClaim,
  source: SponsorKey = settings.key,
  now = new Date(),
): Promise<Transaction | null> {
  const tx = readTransaction(settings, signedXdr);
  const changed = () => new SponsorRejected("changed", "This isn’t the transaction that was prepared for this wallet.");
  if (!tx?.timeBounds) throw changed();
  checkExpiry(tx, now);
  const expected = buildCreation(settings, claim.wallet, source.publicKey, sequenceAfter(tx.sequence, -1), tx.timeBounds);
  if (!Buffer.from(tx.hash()).equals(expected.hash())) throw changed();
  checkSignature(tx, claim.wallet);
  await checkInvite(chain, claim);
  if (await chain.account(claim.wallet)) return null;
  settings.key.sign(tx);
  if (source.publicKey !== settings.key.publicKey) source.sign(tx);
  return tx;
}
