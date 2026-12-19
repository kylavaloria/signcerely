import { describe, expect, it } from "vitest";
import {
  avgFeeXlm,
  bucketKey,
  bucketKeys,
  bucketKeysBetween,
  computeBuckets,
  computeBucketsFor,
  parseRange,
  computeTotals,
  excludeWallets,
  parseWallets,
  sprintProgress,
  uniqueTxs,
  type MetricsInput,
} from "./metrics";

const A = "G" + "A".repeat(55);
const B = "G" + "B".repeat(55);
const C = "G" + "C".repeat(55);
const h = (n: number) => n.toString(16).padStart(64, "0");

describe("bucketKey", () => {
  it("uses Philippine time", () => {
    // 16:30 UTC on Dec 19 is 00:30 on Dec 20 in Manila.
    expect(bucketKey("2026-12-19T16:30:00Z", "day")).toBe("2026-12-20");
    expect(bucketKey("2026-12-19T15:30:00Z", "day")).toBe("2026-12-19");
  });
  it("starts weeks on Monday", () => {
    // Sunday Dec 20 2026 belongs to the week of Monday Dec 14.
    expect(bucketKey("2026-12-20T04:00:00Z", "week")).toBe("2026-12-14");
    expect(bucketKey("2026-12-21T04:00:00Z", "week")).toBe("2026-12-21");
  });
  it("groups months", () => {
    expect(bucketKey("2026-12-31T17:00:00Z", "month")).toBe("2027-01");
  });
});

describe("bucketKeys", () => {
  const now = new Date("2026-12-19T04:00:00Z");
  it("lists recent days oldest first", () => {
    expect(bucketKeys("day", now, 3)).toEqual(["2026-12-17", "2026-12-18", "2026-12-19"]);
  });
  it("lists weeks and months", () => {
    expect(bucketKeys("week", now, 2)).toEqual(["2026-12-07", "2026-12-14"]);
    expect(bucketKeys("month", now, 3)).toEqual(["2026-10", "2026-11", "2026-12"]);
  });
});

describe("uniqueTxs", () => {
  it("merges events that share a hash and keeps the wallet", () => {
    const txs = uniqueTxs([
      { tx_hash: h(1), actor_wallet: null, created_at: "2026-12-19T01:00:01Z", kind: "completed" },
      { tx_hash: h(1), actor_wallet: B, created_at: "2026-12-19T01:00:00Z", kind: "signed" },
    ]);
    expect(txs).toEqual([{ hash: h(1), wallet: B, at: "2026-12-19T01:00:00Z", kind: "signed" }]);
  });
});

const input: MetricsInput = {
  profiles: [
    { wallet_address: A, created_at: "2026-12-18T02:00:00Z" },
    { wallet_address: B, created_at: "2026-12-19T02:00:00Z" },
    { wallet_address: C, created_at: "2026-12-19T03:00:00Z" },
  ],
  completedDocs: [{ sender_wallet: A, completed_at: "2026-12-19T05:00:00Z" }],
  txEvents: [
    { tx_hash: h(1), actor_wallet: A, created_at: "2026-12-18T03:00:00Z", kind: "created" },
    { tx_hash: h(2), actor_wallet: B, created_at: "2026-12-19T04:00:00Z", kind: "signed" },
    { tx_hash: h(3), actor_wallet: C, created_at: "2026-12-19T05:00:00Z", kind: "signed" },
    { tx_hash: h(3), actor_wallet: null, created_at: "2026-12-19T05:00:00Z", kind: "completed" },
  ],
  fees: new Map([
    [h(1), 100_000],
    [h(2), 50_000],
  ]),
};

describe("computeBuckets", () => {
  it("counts per day", () => {
    const rows = computeBuckets(input, "day", new Date("2026-12-19T10:00:00Z"), 2);
    expect(rows.map((r) => [r.key, r.signups, r.docsSigned, r.txs, r.feeKnown, r.activeUsers, r.invitedUsers])).toEqual([
      ["2026-12-18", 1, 0, 1, 1, 1, 0],
      ["2026-12-19", 2, 1, 2, 1, 2, 2],
    ]);
  });
});

describe("computeTotals", () => {
  it("totals all time and since a date", () => {
    expect(computeTotals(input)).toMatchObject({ signups: 3, docsSigned: 1, txs: 3, feeKnown: 2, activeUsers: 3, invitedUsers: 2 });
    expect(computeTotals(input, new Date("2026-12-19T00:00:00Z"))).toMatchObject({ signups: 2, txs: 2, feeKnown: 1 });
  });
  it("drops test wallets", () => {
    const t = computeTotals(excludeWallets(input, new Set([A])));
    expect(t).toMatchObject({ signups: 2, docsSigned: 0, txs: 2 });
  });
});

describe("helpers", () => {
  it("averages fees in XLM", () => {
    expect(avgFeeXlm(150_000, 2)).toBeCloseTo(0.0075);
    expect(avgFeeXlm(0, 0)).toBeNull();
  });
  it("tracks sprint days in Philippine time", () => {
    expect(sprintProgress("2026-12-22", new Date("2026-12-21T16:30:00Z"))).toMatchObject({ day: 1, ended: false });
    expect(sprintProgress("2026-12-22", new Date("2027-01-25T04:00:00Z"))).toMatchObject({ day: 30, ended: true });
    expect(sprintProgress("nope", new Date())).toBeNull();
  });
  it("parses wallet lists", () => {
    expect(parseWallets(`${A}, ${B}\nbad`)).toEqual(new Set([A, B]));
  });
});

describe("date ranges", () => {
  it("parses and orders ranges", () => {
    expect(parseRange("2026-12-19", "2026-12-01")).toEqual({ from: "2026-12-01", to: "2026-12-19" });
    expect(parseRange("2026-12-05", undefined)).toEqual({ from: "2026-12-05", to: "2026-12-05" });
    expect(parseRange("", "bad")).toBeNull();
  });
  it("lists buckets that overlap the range", () => {
    expect(bucketKeysBetween("day", { from: "2026-12-30", to: "2027-01-02" })).toEqual(["2026-12-30", "2026-12-31", "2027-01-01", "2027-01-02"]);
    expect(bucketKeysBetween("week", { from: "2026-12-16", to: "2026-12-29" })).toEqual(["2026-12-14", "2026-12-21", "2026-12-28"]);
    expect(bucketKeysBetween("month", { from: "2026-11-30", to: "2027-01-01" })).toEqual(["2026-11", "2026-12", "2027-01"]);
  });
  it("counts only inside the range, but judges invites on all history", () => {
    const range = { from: "2026-12-19", to: "2026-12-19" };
    const rows = computeBucketsFor(input, "week", bucketKeysBetween("week", range), range);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ signups: 2, txs: 2, invitedUsers: 2 });
    // A's first action was "created" on Dec 18, so a Dec 18 range has no invite sign-ups.
    expect(computeTotals(input, undefined, { from: "2026-12-18", to: "2026-12-18" })).toMatchObject({ signups: 1, txs: 1, invitedUsers: 0 });
  });
});
