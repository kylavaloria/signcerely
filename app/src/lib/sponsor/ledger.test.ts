import { describe, expect, it } from "vitest";
import { memoryLedger, type SponsorLedger } from "./ledger";
import { ROOMY, ledgerCases, newUse } from "./ledger-cases";

describe("sponsor limits, counted in memory", () => {
  // A fresh ledger per call to usedToday, so each daily test starts from 0.
  let ledger: SponsorLedger = memoryLedger();
  ledgerCases(
    () => ledger,
    async () => {
      ledger = memoryLedger();
      return 0;
    },
  );
  it("never gives back a place that was paid for", async () => {
    const l = memoryLedger();
    const use = newUse();
    await l.reserve(use, { documentLimit: 1, dailyLimit: ROOMY });
    await l.record(use.txHash, { sentHash: use.txHash, fee: 1n, ok: true });
    await l.release(use.txHash);
    expect(await l.reserve(use, { documentLimit: 1, dailyLimit: ROOMY })).toBe("already");
  });
  it("starts a new day at midnight in the Philippines", async () => {
    let now = new Date("2026-12-30T15:59:00Z"); // 11:59 PM in Manila
    const l = memoryLedger(() => now);
    const limits = { documentLimit: ROOMY, dailyLimit: 1 };
    expect(await l.reserve(newUse(), limits)).toBe("reserved");
    expect(await l.reserve(newUse(), limits)).toBe("daily-limit");
    now = new Date("2026-12-30T16:00:00Z");
    expect(await l.reserve(newUse(), limits)).toBe("reserved");
  });
});
