import { describe, expect, it } from "vitest";
import { Keypair, xdr } from "@stellar/stellar-sdk";
import { spendable } from "./balance";

function account(o: { xlm: number; sponsoring?: number; sponsored?: number; subEntries?: number; selling?: number }) {
  const { sponsoring = 0, sponsored = 0, subEntries = 0, selling = 0 } = o;
  return new xdr.AccountEntry({
    accountId: Keypair.random().xdrAccountId(),
    balance: BigInt(o.xlm * 10_000_000),
    seqNum: 1n,
    numSubEntries: subEntries,
    inflationDest: null,
    flags: 0,
    homeDomain: "",
    thresholds: Buffer.from([1, 0, 0, 0]),
    signers: [],
    ext: xdr.AccountEntryExt.v1(
      new xdr.AccountEntryExtensionV1({
        liabilities: new xdr.Liabilities({ buying: 0n, selling: BigInt(selling * 10_000_000) }),
        ext: xdr.AccountEntryExtensionV1Ext.v2(
          new xdr.AccountEntryExtensionV2({
            numSponsored: sponsored,
            numSponsoring: sponsoring,
            signerSponsoringIDs: [],
            ext: xdr.AccountEntryExtensionV2Ext.v0(),
          }),
        ),
      }),
    ),
  });
}

describe("sponsor: what an account can spend", () => {
  it("leaves out the 1 XLM every account must keep", () => {
    expect(spendable(account({ xlm: 100 }))).toBe(990_000_000n);
  });
  it("leaves out 1 XLM for each wallet the sponsor created", () => {
    // Each new wallet counts as 2 sponsored entries.
    expect(spendable(account({ xlm: 100, sponsoring: 8 }))).toBe(950_000_000n);
  });
  it("is 0 for a sponsored wallet with 0 XLM, never negative", () => {
    expect(spendable(account({ xlm: 0, sponsored: 2 }))).toBe(0n);
    expect(spendable(account({ xlm: 1, subEntries: 3, selling: 1 }))).toBe(0n);
  });
});
