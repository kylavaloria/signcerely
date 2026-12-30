import { describe, expect, it } from "vitest";
import { Keypair } from "@stellar/stellar-sdk";
import { sponsorCall } from "./sponsor-call";
import { SLOT, callArgs, chain, invite, inviteMessage, DOC_ID, person, settings, signedCall, type CallOptions } from "./test-helpers";

const sponsor = (fn: string, o?: CallOptions) => sponsorCall(settings, chain, signedCall(fn, o).toXDR());

describe("sponsoring a signed call", () => {
  it.each(["approve", "sign", "decline"])("signs a valid %s as the sponsor", async (fn) => {
    const { call, tx } = await sponsor(fn);
    expect(call).toMatchObject({ fn, slot: SLOT });
    expect(tx.feeSource).toBe(settings.key.publicKey);
    expect(tx.signatures).toHaveLength(1);
    const signature = tx.signatures[0].signature.toBytes();
    expect(Keypair.fromPublicKey(settings.key.publicKey).verify(tx.hash(), signature)).toBe(true);
  });
  it("rejects a stranger who copies an invited person's proof", async () => {
    const stranger = Keypair.random();
    const proof = invite.sign(inviteMessage(DOC_ID, SLOT, person.publicKey()));
    const args = callArgs("sign", { wallet: stranger.publicKey(), proof });
    await expect(sponsor("sign", { source: stranger, args })).rejects.toMatchObject({ reason: "not-invited" });
  });
  it("doesn't use the network for a call it can already refuse", async () => {
    const offline = { document: fail, inviteMessage: fail, account: fail, simulate: fail, submit: fail, find: fail };
    const cancel = signedCall("cancel").toXDR();
    await expect(sponsorCall(settings, offline, cancel)).rejects.toMatchObject({ reason: "not-allowed" });
  });
});

async function fail(): Promise<never> {
  throw new Error("The network was used.");
}
