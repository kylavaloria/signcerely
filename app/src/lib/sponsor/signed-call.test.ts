import { describe, expect, it } from "vitest";
import { Address, Asset, Keypair, Networks, Operation, xdr } from "@stellar/stellar-sdk";
import { readSignedCall } from "./signed-call";
import {
  DOC_ID,
  SLOT,
  callArgs,
  hostFunction,
  invocation,
  person,
  settings,
  signedCall,
  sourceAuth,
  type CallOptions,
} from "./test-helpers";

const read = (fn: string, o?: CallOptions) => readSignedCall(settings, signedCall(fn, o).toXDR());
const reason = (run: () => unknown) => {
  try {
    run();
  } catch (e) {
    return (e as { reason?: string }).reason ?? String(e);
  }
  return "accepted";
};

describe("sponsor: the signed call", () => {
  it.each(["approve", "sign", "decline"])("accepts a valid %s", (fn) => {
    expect(read(fn)).toMatchObject({ fn, wallet: person.publicKey(), docId: DOC_ID, slot: SLOT });
  });
  it("rejects create, cancel and any other function", () => {
    for (const fn of ["create", "cancel", "get_document", "toString"]) expect(reason(() => read(fn))).toBe("not-allowed");
  });
  it("rejects another contract", () => {
    const contract = "CDS3E7DNMFRC6XOJXK3F5ID32Y36RGR3PAXKZOR3NC3AYSERIO2XQ4ZV";
    expect(reason(() => read("sign", { contract }))).toBe("not-allowed");
  });
  it("rejects extra operations", () => {
    const pay = Operation.payment({ destination: person.publicKey(), asset: Asset.native(), amount: "1" });
    expect(reason(() => read("sign", { extra: [pay] }))).toBe("not-allowed");
  });
  it("rejects a call with missing or extra arguments", () => {
    expect(reason(() => read("sign", { args: callArgs("approve") }))).toBe("not-allowed");
    expect(reason(() => read("approve", { args: callArgs("sign") }))).toBe("not-allowed");
  });
  it("rejects a call that names a different wallet than its sender", () => {
    const args = callArgs("sign", { wallet: Keypair.random().publicKey() });
    expect(reason(() => read("sign", { args }))).toBe("wrong-wallet");
  });
  it("rejects text that isn't a transaction", () => {
    expect(reason(() => readSignedCall(settings, "not a transaction"))).toBe("unreadable");
  });
  it("rejects a transaction signed for another network", () => {
    expect(reason(() => read("sign", { network: Networks.PUBLIC }))).toBe("bad-signature");
  });
  it("rejects a missing, extra or someone else's signature", () => {
    const other = Keypair.random();
    for (const signers of [[], [other], [person, other]]) {
      expect(reason(() => read("sign", { signers }))).toBe("bad-signature");
    }
  });
  it("rejects a transaction changed after it was signed", () => {
    const original = signedCall("sign");
    const changed = signedCall("sign", { args: callArgs("sign", { slot: 2 }), signers: [] });
    changed.signatures.push(...original.signatures);
    expect(reason(() => readSignedCall(settings, changed.toXDR()))).toBe("bad-signature");
  });
  it("rejects permission for any other call", () => {
    const sign = invocation(hostFunction("sign", callArgs("sign")));
    const cancel = invocation(hostFunction("cancel", callArgs("cancel")));
    const nested = invocation(hostFunction("sign", callArgs("sign")), [cancel]);
    const otherWallet = new xdr.SorobanAuthorizationEntry({
      credentials: xdr.SorobanCredentials.sorobanCredentialsAddress(
        new xdr.SorobanAddressCredentials({
          address: new Address(Keypair.random().publicKey()).toScAddress(),
          nonce: 1n,
          signatureExpirationLedger: 1,
          signature: xdr.ScVal.scvVoid(),
        }),
      ),
      rootInvocation: sign,
    });
    for (const auth of [[], [sourceAuth(cancel)], [sourceAuth(nested)], [sourceAuth(sign), sourceAuth(cancel)], [otherWallet]]) {
      expect(reason(() => read("sign", { auth }))).toBe("extra-permission");
    }
  });
  it("rejects a transaction with no expiry, a past one or one too far away", () => {
    const now = Math.floor(Date.now() / 1000);
    for (const maxTime of [0, now - 1, now + 2 * 60 * 60]) {
      expect(reason(() => read("sign", { maxTime }))).toBe("expired");
    }
  });
});
