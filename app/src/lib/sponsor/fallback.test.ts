import { describe, expect, it } from "vitest";
import { fallback, takePlace } from "./fallback";
import { memoryLedger } from "./ledger";
import { newUse } from "./ledger-cases";
import { chain, person, settings, signedCall } from "./test-helpers";

const wallet = person.publicKey();
const holding = (stroops: bigint) => ({ ...chain, account: async () => ({ sequence: "1", spendable: stroops }) });

describe("sponsor: running low", () => {
  it("takes a place while the sponsor has enough XLM", async () => {
    expect(await takePlace(settings, holding(settings.minBalance), memoryLedger(), newUse())).toBe("reserved");
  });
  it("stops below the minimum balance without taking a place", async () => {
    const ledger = memoryLedger();
    const use = newUse();
    expect(await takePlace(settings, holding(settings.minBalance - 1n), ledger, use)).toBe("low-balance");
    expect(await ledger.reserve(use, settings)).toBe("reserved");
  });
  it("uses the limits from the settings", async () => {
    const strict = { ...settings, documentLimit: 1 };
    const ledger = memoryLedger();
    const use = newUse();
    expect(await takePlace(strict, chain, ledger, use)).toBe("reserved");
    expect(await takePlace(strict, chain, ledger, newUse(use.docId))).toBe("document-limit");
  });
});

describe("sponsor: when it can't pay", () => {
  const tx = signedCall("sign", { fee: "100", resourceFee: "50000" });
  const fee = BigInt(tx.fee);

  it("lets a wallet with enough XLM send the same signed transaction itself", async () => {
    expect(await fallback(holding(fee), "daily-limit", wallet, tx)).toEqual({
      status: "pay-own-fee",
      signedXdr: tx.toXDR(),
      maxFee: fee,
    });
  });
  it("asks a wallet with too little XLM to try again later", async () => {
    for (const reason of ["document-limit", "daily-limit", "low-balance"] as const) {
      const result = await fallback(holding(fee - 1n), reason, wallet, tx);
      expect(result).toMatchObject({ status: "try-later", message: expect.stringMatching(/try again/) });
    }
    expect(await fallback(holding(0n), "daily-limit", wallet, tx)).toMatchObject({ status: "try-later" });
  });
  it("asks a wallet with no account yet to try again later", async () => {
    expect(await fallback(chain, "daily-limit", wallet, tx)).toMatchObject({ status: "try-later" });
    expect(await fallback(holding(fee), "daily-limit", wallet, null)).toMatchObject({ status: "try-later" });
  });
});
