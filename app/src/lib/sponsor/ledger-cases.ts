import { randomBytes } from "node:crypto";
import { expect, it } from "vitest";
import { Keypair } from "@stellar/stellar-sdk";
import type { SponsoredUse, SponsorLedger } from "./ledger";

const hex = () => randomBytes(32).toString("hex");
export const newUse = (docId = hex()): SponsoredUse => ({
  txHash: hex(),
  kind: "call",
  docId,
  slot: 1,
  wallet: Keypair.random().publicKey(),
});
export const ROOMY = 100_000;

/** What every ledger must do, whether it keeps count in memory or in the database. */
export function ledgerCases(ledger: () => SponsorLedger, usedToday: () => Promise<number>) {
  it("stops at the document limit, and other documents go on", async () => {
    const limits = { documentLimit: 2, dailyLimit: ROOMY };
    const doc = hex();
    expect(await ledger().reserve(newUse(doc), limits)).toBe("reserved");
    expect(await ledger().reserve(newUse(doc), limits)).toBe("reserved");
    expect(await ledger().reserve(newUse(doc), limits)).toBe("document-limit");
    expect(await ledger().reserve(newUse(), limits)).toBe("reserved");
  });
  it("stops at the daily limit for all documents together", async () => {
    const limits = { documentLimit: 40, dailyLimit: (await usedToday()) + 1 };
    expect(await ledger().reserve(newUse(), limits)).toBe("reserved");
    expect(await ledger().reserve(newUse(), limits)).toBe("daily-limit");
  });
  it("lets only one of many simultaneous requests take the last place", async () => {
    const doc = hex();
    const limits = { documentLimit: 5, dailyLimit: ROOMY };
    const results = await Promise.all(Array.from({ length: 20 }, () => ledger().reserve(newUse(doc), limits)));
    expect(results.filter((r) => r === "reserved")).toHaveLength(5);
    expect(results.filter((r) => r === "document-limit")).toHaveLength(15);
  });
  it("counts the same transaction once, also when it is sent twice at the same time", async () => {
    const use = newUse();
    const limits = { documentLimit: 2, dailyLimit: ROOMY };
    const both = await Promise.all([ledger().reserve(use, limits), ledger().reserve(use, limits)]);
    expect(both.sort()).toEqual(["already", "reserved"]);
    expect(await ledger().reserve(newUse(use.docId), limits)).toBe("reserved");
    expect(await ledger().reserve(use, limits)).toBe("already");
  });
  it("gives the place back when the network never accepted the transaction", async () => {
    const use = newUse();
    const limits = { documentLimit: 1, dailyLimit: ROOMY };
    await ledger().reserve(use, limits);
    await ledger().release(use.txHash);
    expect(await ledger().reserve(use, limits)).toBe("reserved");
    expect(await ledger().reserve(newUse(use.docId), limits)).toBe("document-limit");
  });
}
