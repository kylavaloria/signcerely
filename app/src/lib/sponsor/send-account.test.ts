import { describe, expect, it } from "vitest";
import { Keypair } from "@stellar/stellar-sdk";
import { prepareAccount, signAccount } from "./account";
import type { SponsorChain } from "./chain";
import { sendAccount } from "./send-account";
import { DOC_ID, SLOT, chain, invite, inviteMessage, settings } from "./test-helpers";
import { txHash, type SubmitResult } from "./submit";

/** A made-up network that, like the real one, takes each sequence number once and charges only for what it accepts. */
function network() {
  const accounts = new Set<string>();
  let sequence = 7n;
  let charged = 0;
  const net: SponsorChain = {
    ...chain,
    account: async (a) =>
      a === settings.key.publicKey || accounts.has(a) ? { sequence: String(sequence), spendable: 5_000_000_000n } : null,
    submit: async (tx): Promise<SubmitResult> => {
      const hash = txHash(tx);
      if (!("sequence" in tx) || BigInt(tx.sequence) !== sequence + 1n) return { status: "not-sent", hash, code: "txBadSeq" };
      sequence++;
      charged++;
      const op = tx.operations[1];
      if (op.type === "createAccount") accounts.add(op.destination);
      return { status: "confirmed", hash, fee: 300n };
    },
  };
  return { net, charged: () => charged };
}

async function creation(net: SponsorChain, person: Keypair) {
  const wallet = person.publicKey();
  const claim = { docId: DOC_ID, slot: SLOT, wallet, inviteProof: invite.sign(inviteMessage(DOC_ID, SLOT, wallet)) };
  const tx = (await prepareAccount(settings, net, claim))!;
  tx.sign(person);
  return { wallet, tx: (await signAccount(settings, net, tx.toXDR(), claim))! };
}

describe("sponsor: two account creations at the same time", () => {
  it("creates one, asks the other to try again, and pays once", async () => {
    const { net, charged } = network();
    const [a, b] = [await creation(net, Keypair.random()), await creation(net, Keypair.random())];
    expect(await sendAccount(net, a.tx, a.wallet)).toMatchObject({ status: "created", fee: 300n });
    expect(await sendAccount(net, b.tx, b.wallet)).toMatchObject({ status: "try-again", message: expect.stringMatching(/try again/) });
    expect(charged()).toBe(1);
  });
  it("lets the second person in when they try again", async () => {
    const { net } = network();
    const person = Keypair.random();
    const [a, b] = [await creation(net, Keypair.random()), await creation(net, person)];
    await sendAccount(net, a.tx, a.wallet);
    await sendAccount(net, b.tx, b.wallet);
    const again = await creation(net, person);
    expect(await sendAccount(net, again.tx, again.wallet)).toMatchObject({ status: "created" });
  });
  it("pays once when the same person sends it twice", async () => {
    const { net, charged } = network();
    const { tx, wallet } = await creation(net, Keypair.random());
    await sendAccount(net, tx, wallet);
    expect(await sendAccount(net, tx, wallet)).toEqual({ status: "exists", unused: true });
    expect(charged()).toBe(1);
  });
});
