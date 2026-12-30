import { describe, expect, it } from "vitest";
import { Keypair } from "@stellar/stellar-sdk";
import { checkInvite } from "./invite";
import { DOC_ID, SLOT, chain, invite, inviteMessage, person } from "./test-helpers";

const wallet = person.publicKey();
const claim = (o: { docId?: string; slot?: number; wallet?: string; proof?: Uint8Array } = {}) => ({
  docId: o.docId ?? DOC_ID,
  slot: o.slot ?? SLOT,
  wallet: o.wallet ?? wallet,
  inviteProof: o.proof ?? invite.sign(inviteMessage(DOC_ID, SLOT, wallet)),
});
const refused = { reason: "not-invited" };

describe("sponsor: the invite proof", () => {
  it("accepts the invited wallet", async () => {
    await expect(checkInvite(chain, claim())).resolves.toBeUndefined();
  });
  it("rejects a proof copied by another wallet", async () => {
    await expect(checkInvite(chain, claim({ wallet: Keypair.random().publicKey() }))).rejects.toMatchObject(refused);
  });
  it("rejects a proof made with a different key, or a broken one", async () => {
    const forged = Keypair.random().sign(inviteMessage(DOC_ID, SLOT, wallet));
    await expect(checkInvite(chain, claim({ proof: forged }))).rejects.toMatchObject(refused);
    await expect(checkInvite(chain, claim({ proof: Buffer.alloc(64) }))).rejects.toMatchObject(refused);
  });
  it("rejects a proof used for another spot or a spot that doesn't exist", async () => {
    await expect(checkInvite(chain, claim({ slot: 0 }))).rejects.toMatchObject(refused);
    await expect(checkInvite(chain, claim({ slot: 9 }))).rejects.toMatchObject(refused);
  });
  it("rejects a document that isn't on the contract", async () => {
    await expect(checkInvite(chain, claim({ docId: "ff".repeat(32) }))).rejects.toMatchObject(refused);
  });
  it("rejects a document that is completed, declined or cancelled", async () => {
    const closed = { ...chain, document: async () => ({ ...(await chain.document(DOC_ID))!, pending: false }) };
    await expect(checkInvite(closed, claim())).rejects.toMatchObject({ reason: "would-fail" });
  });
});
