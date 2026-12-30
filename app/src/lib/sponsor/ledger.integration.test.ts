import { createClient } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";
import { databaseLedger } from "./ledger-db";
import { ROOMY, ledgerCases, newUse } from "./ledger-cases";

// Runs only against a local, throwaway Supabase, never a hosted one:
//   SPONSOR_DB=1 SUPABASE_URL=http://127.0.0.1:54321 SUPABASE_SECRET_KEY=... npx vitest run src/lib/sponsor/ledger.integration.test.ts
const url = process.env.SUPABASE_URL ?? "";
const local = /^http:\/\/(localhost|127\.0\.0\.1):/.test(url);

describe.skipIf(process.env.SPONSOR_DB !== "1" || !local)("sponsor limits, counted in the database", () => {
  const client = () =>
    createClient(url || "http://localhost:1", process.env.SUPABASE_SECRET_KEY || "none", { auth: { persistSession: false } });
  const table = () => client().from("sponsored_transactions");
  const ledger = () => databaseLedger(client());

  const usedToday = async () => {
    const midnight = new Date(Math.floor((Date.now() + 8 * 3_600_000) / 86_400_000) * 86_400_000 - 8 * 3_600_000);
    const { count } = await table()
      .select("*", { count: "exact", head: true })
      .gte("created_at", midnight.toISOString())
      .neq("status", "released");
    return count ?? 0;
  };

  ledgerCases(ledger, usedToday);
  it("doesn't count yesterday's transactions toward today", async () => {
    const dailyLimit = (await usedToday()) + 1;
    const use = newUse();
    expect(await ledger().reserve(use, { documentLimit: 40, dailyLimit })).toBe("reserved");
    expect(await ledger().reserve(newUse(), { documentLimit: 40, dailyLimit })).toBe("daily-limit");
    await table().update({ created_at: new Date(Date.now() - 86_400_000).toISOString() }).eq("tx_hash", use.txHash);
    expect(await ledger().reserve(newUse(), { documentLimit: 40, dailyLimit })).toBe("reserved");
  });
  it("keeps the spot, hash and fee of each payment, and never releases a paid one", async () => {
    const use = newUse();
    await ledger().reserve(use, { documentLimit: 40, dailyLimit: ROOMY });
    await ledger().record(use.txHash, { sentHash: "ab".repeat(32), fee: 182826n, ok: true });
    await ledger().release(use.txHash);
    const { data } = await table().select("slot, status, sent_hash, fee_stroops").eq("tx_hash", use.txHash).single();
    expect(data).toEqual({ slot: 1, status: "paid", sent_hash: "ab".repeat(32), fee_stroops: 182826 });
  });
  it("can't be used with the public key", async () => {
    const visitor = createClient(url, process.env.SUPABASE_PUBLISHABLE_KEY ?? "none", { auth: { persistSession: false } });
    await expect(databaseLedger(visitor).reserve(newUse(), { documentLimit: 40, dailyLimit: ROOMY })).rejects.toThrow();
  });
});
