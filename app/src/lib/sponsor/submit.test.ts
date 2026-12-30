import { describe, expect, it } from "vitest";
import { xdr, type rpc } from "@stellar/stellar-sdk";
import { submit, txHash } from "./submit";
import { signedCall } from "./test-helpers";

const tx = signedCall("sign");
const hash = txHash(tx);
const refusal = (result: xdr.TransactionResultResult) =>
  new xdr.TransactionResult({ feeCharged: 0n, result, ext: xdr.TransactionResultExt.v0() });

const run = (sent: object, final: object = {}) =>
  submit(
    {
      sendTransaction: async () => sent as rpc.Api.SendTransactionResponse,
      pollTransaction: async () => final as rpc.Api.GetTransactionResponse,
    },
    tx,
  );

describe("sponsor: sending a transaction", () => {
  it("uses the 64-character hash that explorers show", () => {
    expect(hash).toMatch(/^[0-9a-f]{64}$/);
  });
  it("returns the hash and the fee once it is confirmed", async () => {
    const final = { status: "SUCCESS", resultXdr: { feeCharged: 300n } };
    expect(await run({ status: "PENDING" }, final)).toEqual({ status: "confirmed", hash, fee: 300n });
  });
  it("treats the same transaction sent twice as the first one", async () => {
    const final = { status: "SUCCESS", resultXdr: { feeCharged: 300n } };
    expect(await run({ status: "DUPLICATE" }, final)).toMatchObject({ status: "confirmed", hash });
  });
  it("still reports the fee when it fails on the network", async () => {
    expect(await run({ status: "PENDING" }, { status: "FAILED", resultXdr: { feeCharged: 200n } })).toEqual({
      status: "failed",
      hash,
      fee: 200n,
    });
  });
  it("reports a refusal, where nothing was paid, with the network's code", async () => {
    const errorResult = refusal(xdr.TransactionResultResult.txBadSeq());
    expect(await run({ status: "ERROR", errorResult })).toEqual({ status: "not-sent", hash, code: "txBadSeq" });
    expect(await run({ status: "TRY_AGAIN_LATER" })).toMatchObject({ status: "not-sent", code: "busy" });
  });
  it("finds the code inside a fee bump", async () => {
    const inner = new xdr.InnerTransactionResult({
      feeCharged: 0n,
      result: xdr.InnerTransactionResultResult.txBadSeq(),
      ext: xdr.InnerTransactionResultExt.v0(),
    });
    const pair = new xdr.InnerTransactionResultPair({ transactionHash: tx.hash(), result: inner });
    const errorResult = refusal(xdr.TransactionResultResult.txFeeBumpInnerFailed(pair));
    expect(await run({ status: "ERROR", errorResult })).toMatchObject({ code: "txBadSeq" });
  });
  it("doesn't guess when there is no answer", async () => {
    expect(await run({ status: "PENDING" }, { status: "NOT_FOUND" })).toEqual({ status: "unknown", hash });
    const offline = async () => Promise.reject(new Error("offline"));
    expect(await submit({ sendTransaction: offline, pollTransaction: offline }, tx)).toEqual({ status: "unknown", hash });
  });
});
