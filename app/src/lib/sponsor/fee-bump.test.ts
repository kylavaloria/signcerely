import { describe, expect, it } from "vitest";
import { FeeBumpTransaction, Networks, TransactionBuilder } from "@stellar/stellar-sdk";
import { wrapWithSponsor } from "./fee-bump";
import { person, settings, signedCall } from "./test-helpers";

describe("sponsor: paying the fee", () => {
  it("leaves the wallet's transaction unchanged inside", () => {
    const tx = signedCall("sign");
    const wrapped = wrapWithSponsor(settings, tx);
    settings.key.sign(wrapped);
    const sent = TransactionBuilder.fromXDR(wrapped.toXDR(), Networks.TESTNET) as FeeBumpTransaction;
    expect(sent.innerTransaction.toXDR()).toBe(tx.toXDR());
    expect(sent.innerTransaction.hash()).toEqual(tx.hash());
  });
  it("makes the sponsor the fee source and keeps the person as the source", () => {
    const wrapped = wrapWithSponsor(settings, signedCall("approve"));
    expect(wrapped.feeSource).toBe(settings.key.publicKey);
    expect(wrapped.innerTransaction.source).toBe(person.publicKey());
  });
  it("accepts a fee at the limit and rejects one above it", () => {
    // Total: 2 x the 100 stroop base fee, plus the resource fee.
    expect(wrapWithSponsor(settings, signedCall("sign", { resourceFee: "1999800" })).fee).toBe("2000000");
    expect(() => wrapWithSponsor(settings, signedCall("sign", { resourceFee: "1999801" }))).toThrow(/above the limit of 0.2 XLM/);
  });
  it("counts a high bid for a place in the ledger", () => {
    expect(() => wrapWithSponsor(settings, signedCall("sign", { fee: "1000000" }))).toThrow(/above the limit/);
  });
});
