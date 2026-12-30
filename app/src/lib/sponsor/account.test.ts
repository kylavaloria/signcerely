import { describe, expect, it } from "vitest";
import { Account, Keypair, Networks, Operation, TransactionBuilder, type xdr } from "@stellar/stellar-sdk";
import { prepareAccount, signAccount } from "./account";
import { SponsorKey } from "./key";
import { DOC_ID, SLOT, chain, invite, inviteMessage, person, settings } from "./test-helpers";

const wallet = person.publicKey();
const sponsor = settings.key.publicKey;
const claimFor = (who: string) => ({
  docId: DOC_ID,
  slot: SLOT,
  wallet: who,
  inviteProof: invite.sign(inviteMessage(DOC_ID, SLOT, who)),
});
const claim = claimFor(wallet);

/** Prepare the creation and sign it the way the person's wallet does. */
async function signed(source?: SponsorKey) {
  const tx = (await prepareAccount(settings, chain, claim, source))!;
  tx.sign(person);
  return tx.toXDR();
}

/** A creation someone built themselves, signed by the person. */
function custom(ops: xdr.Operation[], o: { fee?: string; signers?: Keypair[] } = {}) {
  const builder = new TransactionBuilder(new Account(sponsor, "7"), { fee: o.fee ?? "100", networkPassphrase: Networks.TESTNET });
  for (const op of ops) builder.addOperation(op);
  const tx = builder.setTimeout(300).build();
  for (const key of o.signers ?? [person]) tx.sign(key);
  return tx.toXDR();
}
const begin = (id = wallet) => Operation.beginSponsoringFutureReserves({ source: sponsor, sponsoredId: id });
const create = (startingBalance = "0", destination = wallet) => Operation.createAccount({ source: sponsor, destination, startingBalance });
const end = (source = wallet) => Operation.endSponsoringFutureReserves({ source });
const refused = (xdr: string, reason: string) =>
  expect(signAccount(settings, chain, xdr, claim)).rejects.toMatchObject({ reason });

describe("sponsor: preparing an account for a wallet with 0 XLM", () => {
  it("builds exactly three operations with a starting balance of 0", async () => {
    const tx = (await prepareAccount(settings, chain, claim))!;
    expect(tx.operations).toMatchObject([
      { type: "beginSponsoringFutureReserves", source: sponsor, sponsoredId: wallet },
      { type: "createAccount", source: sponsor, destination: wallet, startingBalance: "0.0000000" },
      { type: "endSponsoringFutureReserves", source: wallet },
    ]);
    expect(tx.sequence).toBe("8");
    expect(tx.signatures).toHaveLength(0);
  });
  it("skips a wallet that already has an account", async () => {
    const there = { ...chain, account: async () => ({ sequence: "1", spendable: 0n }) };
    expect(await prepareAccount(settings, there, claim)).toBeNull();
    expect(await signAccount(settings, there, await signed(), claim)).toBeNull();
  });
  it("rejects a wallet that wasn't invited", async () => {
    const stranger = { ...claim, wallet: Keypair.random().publicKey() };
    await expect(prepareAccount(settings, chain, stranger)).rejects.toMatchObject({ reason: "not-invited" });
  });
});

describe("sponsor: signing the account creation", () => {
  it("adds the sponsor's signature to the one the person signed", async () => {
    const tx = (await signAccount(settings, chain, await signed(), claim))!;
    expect(tx.signatures).toHaveLength(2);
    expect(Keypair.fromPublicKey(sponsor).verify(tx.hash(), tx.signatures[1].signature.toBytes())).toBe(true);
  });
  it("lets another account send it, so many people can join at once", async () => {
    const source = new SponsorKey(Keypair.random().secret());
    const tx = (await signAccount(settings, chain, await signed(source), claim, source))!;
    expect(tx.source).toBe(source.publicKey);
    expect(tx.signatures).toHaveLength(3);
    await expect(signAccount(settings, chain, await signed(source), claim)).rejects.toMatchObject({ reason: "changed" });
  });
  it("accepts only the transaction it would build itself", async () => {
    expect(await signAccount(settings, chain, custom([begin(), create(), end()]), claim)).not.toBeNull();
  });
  it("rejects a starting balance above 0", async () => {
    await refused(custom([begin(), create("1"), end()]), "changed");
  });
  it("rejects an extra, missing or different operation", async () => {
    const pay = Operation.accountMerge({ source: sponsor, destination: wallet });
    await refused(custom([begin(), create(), end(), pay]), "changed");
    await refused(custom([begin(), create(), pay]), "changed");
    await refused(custom([begin(), end()]), "changed");
  });
  it("rejects a different wallet than the invited one", async () => {
    const other = Keypair.random();
    const id = other.publicKey();
    await refused(custom([begin(id), create("0", id), end(id)], { signers: [other] }), "changed");
  });
  it("rejects a higher fee", async () => {
    await refused(custom([begin(), create(), end()], { fee: "100000" }), "changed");
  });
  it("rejects a missing or someone else's signature", async () => {
    await refused(custom([begin(), create(), end()], { signers: [] }), "bad-signature");
    await refused(custom([begin(), create(), end()], { signers: [Keypair.random()] }), "bad-signature");
  });
  it("rejects an uninvited wallet even when everything else matches", async () => {
    const forged = { ...claim, inviteProof: Buffer.alloc(64, 1) };
    await expect(signAccount(settings, chain, await signed(), forged)).rejects.toMatchObject({ reason: "not-invited" });
  });
  it("rejects a creation that has expired", async () => {
    const later = new Date(Date.now() + 10 * 60 * 1000);
    await expect(signAccount(settings, chain, await signed(), claim, settings.key, later)).rejects.toMatchObject({ reason: "expired" });
  });
});
