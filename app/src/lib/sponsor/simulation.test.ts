import { describe, expect, it } from "vitest";
import type { rpc } from "@stellar/stellar-sdk";
import { checkSimulation } from "./simulation";
import { chain, contractKey, signedCall, simulation } from "./test-helpers";

const other = contractKey("CDS3E7DNMFRC6XOJXK3F5ID32Y36RGR3PAXKZOR3NC3AYSERIO2XQ4ZV");
const run = (sim: object, tx = signedCall("sign")) =>
  checkSimulation({ ...chain, simulate: async () => sim as rpc.Api.SimulateTransactionResponse }, tx);

describe("sponsor: the simulation", () => {
  it("accepts a call the contract would accept", async () => {
    await expect(run(simulation())).resolves.toBeUndefined();
  });
  it("rejects a call the contract would refuse, with the contract's error number", async () => {
    const failed = { _parsed: true, id: "1", latestLedger: 1, events: [], error: "HostError: Error(Contract, #14)" };
    await expect(run(failed)).rejects.toMatchObject({ reason: "would-fail", message: expect.stringContaining("error 14") });
  });
  it("rejects a call that needs an archived record restored first", async () => {
    const { transactionData } = simulation();
    const restore = { ...simulation(), result: {}, restorePreamble: { minResourceFee: "1", transactionData } };
    await expect(run(restore)).rejects.toMatchObject({ reason: "would-fail" });
  });
  it("rejects a transaction that leaves out a record the call needs", async () => {
    await expect(run(simulation({ readOnly: [other] }))).rejects.toMatchObject({ reason: "would-fail" });
    await expect(run(simulation({ readWrite: [other] }))).rejects.toMatchObject({ reason: "would-fail" });
    await expect(run(simulation({ readWrite: [other] }), signedCall("sign", { readWrite: [other, contractKey()] }))).resolves.toBeUndefined();
  });
});
