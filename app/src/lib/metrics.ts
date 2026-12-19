/**
 * Usage numbers for the admin metrics page. Pure functions only, so they can
 * be tested without a database. Days, weeks and months follow Philippine
 * time (UTC+8, no daylight saving); weeks start on Monday.
 */

export type Period = "day" | "week" | "month";

export type ProfileRow = { wallet_address: string; created_at: string };
export type CompletedDocRow = { sender_wallet: string; completed_at: string };
export type TxEventRow = { tx_hash: string; actor_wallet: string | null; created_at: string; kind: string };

export type MetricsInput = {
  profiles: ProfileRow[];
  completedDocs: CompletedDocRow[];
  txEvents: TxEventRow[];
  /** Fee charged per transaction hash, in stroops. Missing hashes are unknown. */
  fees: Map<string, number>;
};

export type Bucket = {
  key: string;
  label: string;
  signups: number;
  docsSigned: number;
  txs: number;
  /** Sum of known fees in stroops, and how many transactions it covers. */
  feeStroops: number;
  feeKnown: number;
  activeUsers: number;
  invitedUsers: number;
};

export type Tx = { hash: string; wallet: string | null; at: string; kind: string };

const OFFSET_MS = 8 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** A Date whose UTC fields read as Philippine local time. */
function local(iso: string | Date): Date {
  const t = typeof iso === "string" ? Date.parse(iso) : iso.getTime();
  return new Date(t + OFFSET_MS);
}

const ymd = (d: Date) => d.toISOString().slice(0, 10);

export function bucketKey(iso: string | Date, period: Period): string {
  const d = local(iso);
  if (period === "day") return ymd(d);
  if (period === "month") return ymd(d).slice(0, 7);
  const sinceMonday = (d.getUTCDay() + 6) % 7;
  return ymd(new Date(d.getTime() - sinceMonday * DAY_MS));
}

function label(key: string, period: Period): string {
  const [y, m, dd] = key.split("-").map(Number);
  if (period === "month") return `${MONTHS[m - 1]} ${y}`;
  if (period === "day") return `${MONTHS[m - 1]} ${dd}`;
  const end = new Date(Date.UTC(y, m - 1, dd) + 6 * DAY_MS);
  const endLabel = end.getUTCMonth() === m - 1 ? `${end.getUTCDate()}` : `${MONTHS[end.getUTCMonth()]} ${end.getUTCDate()}`;
  return `${MONTHS[m - 1]} ${dd}–${endLabel}`;
}

/** The last `count` bucket keys up to and including `now`, oldest first. */
export function bucketKeys(period: Period, now: Date, count: number): string[] {
  const keys: string[] = [];
  const d = local(now);
  for (let i = count - 1; i >= 0; i--) {
    let at: Date;
    if (period === "day") at = new Date(d.getTime() - i * DAY_MS);
    else if (period === "week") at = new Date(d.getTime() - i * 7 * DAY_MS);
    else at = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - i, 1));
    // `at` is already in local time, so key it without shifting again.
    keys.push(bucketKey(new Date(at.getTime() - OFFSET_MS), period));
  }
  return keys;
}

export const DEFAULT_COUNTS: Record<Period, number> = { day: 30, week: 12, month: 12 };

/** Most buckets one table may show, so a huge range can't freeze the page. */
export const MAX_BUCKETS = 400;

const isYmd = (v: string | undefined): v is string => !!v && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(`${v}T00:00:00Z`));

/** Start of a Philippine calendar day, as a real instant. */
export function phDayStart(ymd: string): Date {
  return new Date(Date.parse(`${ymd}T00:00:00Z`) - OFFSET_MS);
}

export type Range = { from: string; to: string };

/**
 * A date range from the page's From/To pickers (YYYY-MM-DD, Philippine
 * dates). Missing or invalid values give null; reversed dates are swapped.
 */
export function parseRange(from: string | undefined, to: string | undefined): Range | null {
  if (!isYmd(from) && !isYmd(to)) return null;
  const a = isYmd(from) ? from : (to as string);
  const b = isYmd(to) ? to : (from as string);
  return a <= b ? { from: a, to: b } : { from: b, to: a };
}

/** Every bucket key that overlaps the range, oldest first (capped at MAX_BUCKETS, keeping the newest). */
export function bucketKeysBetween(period: Period, range: Range): string[] {
  const keys: string[] = [];
  const end = bucketKey(phDayStart(range.to), period);
  let d = phDayStart(range.from);
  let key = bucketKey(d, period);
  while (key <= end) {
    keys.push(key);
    // Step at least a day, then move to the next bucket.
    do {
      d = new Date(d.getTime() + DAY_MS);
    } while (bucketKey(d, period) === key);
    key = bucketKey(d, period);
  }
  return keys.slice(-MAX_BUCKETS);
}

/**
 * One row per transaction hash. Several events can share a hash (the last
 * signature also completes the document); keep the earliest time and the
 * event that names a wallet.
 */
export function uniqueTxs(events: TxEventRow[]): Tx[] {
  const byHash = new Map<string, Tx>();
  for (const e of events) {
    if (!e.tx_hash) continue;
    const seen = byHash.get(e.tx_hash);
    if (!seen) {
      byHash.set(e.tx_hash, { hash: e.tx_hash, wallet: e.actor_wallet, at: e.created_at, kind: e.kind });
      continue;
    }
    if (!seen.wallet && e.actor_wallet) {
      seen.wallet = e.actor_wallet;
      seen.kind = e.kind;
    }
    if (e.created_at < seen.at) seen.at = e.created_at;
  }
  return [...byHash.values()];
}

/** Drop everything done by the given wallets (the builder's own test wallets). */
export function excludeWallets(input: MetricsInput, wallets: Set<string>): MetricsInput {
  if (wallets.size === 0) return input;
  return {
    profiles: input.profiles.filter((p) => !wallets.has(p.wallet_address)),
    completedDocs: input.completedDocs.filter((d) => !wallets.has(d.sender_wallet)),
    txEvents: input.txEvents.filter((e) => !e.actor_wallet || !wallets.has(e.actor_wallet)),
    fees: input.fees,
  };
}

/**
 * Wallets whose first on-chain action was signing or declining someone
 * else's document, keyed by the time of that first action.
 */
export function invitedFirstActions(txs: Tx[]): Map<string, string> {
  const first = new Map<string, Tx>();
  for (const t of txs) {
    if (!t.wallet) continue;
    const seen = first.get(t.wallet);
    if (!seen || t.at < seen.at) first.set(t.wallet, t);
  }
  const out = new Map<string, string>();
  for (const [wallet, t] of first) if (t.kind === "signed" || t.kind === "declined") out.set(wallet, t.at);
  return out;
}

export function computeBuckets(input: MetricsInput, period: Period, now: Date, count = DEFAULT_COUNTS[period]): Bucket[] {
  return computeBucketsFor(input, period, bucketKeys(period, now, count));
}

/**
 * Counts for the given buckets. With a range, events outside it are left
 * out even when their week or month overlaps the range.
 */
export function computeBucketsFor(input: MetricsInput, period: Period, keys: string[], range?: Range): Bucket[] {
  // "First action" must look at all history, not just the range.
  const invitedFirst = invitedFirstActions(uniqueTxs(input.txEvents));
  const inRange = range ? rangeTest(range) : () => true;
  if (range) input = clipToRange(input, range);
  const rows = new Map<string, Bucket>(
    keys.map((key) => [
      key,
      { key, label: label(key, period), signups: 0, docsSigned: 0, txs: 0, feeStroops: 0, feeKnown: 0, activeUsers: 0, invitedUsers: 0 },
    ]),
  );
  const at = (iso: string) => rows.get(bucketKey(iso, period));

  for (const p of input.profiles) {
    const b = at(p.created_at);
    if (b) b.signups++;
  }
  for (const d of input.completedDocs) {
    const b = at(d.completed_at);
    if (b) b.docsSigned++;
  }
  const txs = uniqueTxs(input.txEvents);
  const active = new Map<string, Set<string>>();
  for (const t of txs) {
    const b = at(t.at);
    if (!b) continue;
    b.txs++;
    const fee = input.fees.get(t.hash);
    if (fee !== undefined) {
      b.feeStroops += fee;
      b.feeKnown++;
    }
    if (t.wallet) {
      if (!active.has(b.key)) active.set(b.key, new Set());
      active.get(b.key)!.add(t.wallet);
    }
  }
  for (const [key, wallets] of active) rows.get(key)!.activeUsers = wallets.size;
  for (const firstAt of invitedFirst.values()) {
    if (!inRange(firstAt)) continue;
    const b = at(firstAt);
    if (b) b.invitedUsers++;
  }
  return keys.map((k) => rows.get(k)!);
}

export type Totals = {
  signups: number;
  docsSigned: number;
  txs: number;
  feeStroops: number;
  feeKnown: number;
  activeUsers: number;
  invitedUsers: number;
};

/** All-time totals, or since `from` when given. */
function rangeTest(range: Range): (iso: string) => boolean {
  const start = phDayStart(range.from).getTime();
  const end = phDayStart(range.to).getTime() + DAY_MS;
  return (iso) => {
    const t = Date.parse(iso);
    return t >= start && t < end;
  };
}

/** Keep only events inside the range (Philippine dates, both ends included). */
export function clipToRange(input: MetricsInput, range: Range): MetricsInput {
  const inside = rangeTest(range);
  return {
    profiles: input.profiles.filter((p) => inside(p.created_at)),
    completedDocs: input.completedDocs.filter((d) => inside(d.completed_at)),
    txEvents: input.txEvents.filter((e) => inside(e.created_at)),
    fees: input.fees,
  };
}

/** All-time totals, since `from` when given, or only inside `range`. */
export function computeTotals(input: MetricsInput, from?: Date, range?: Range): Totals {
  const allTxs = uniqueTxs(input.txEvents);
  const inRange = range ? rangeTest(range) : () => true;
  if (range) input = clipToRange(input, range);
  const after = (iso: string) => !from || Date.parse(iso) >= from.getTime();
  const txs = uniqueTxs(input.txEvents).filter((t) => after(t.at));
  let feeStroops = 0;
  let feeKnown = 0;
  for (const t of txs) {
    const fee = input.fees.get(t.hash);
    if (fee !== undefined) {
      feeStroops += fee;
      feeKnown++;
    }
  }
  return {
    signups: input.profiles.filter((p) => after(p.created_at)).length,
    docsSigned: input.completedDocs.filter((d) => after(d.completed_at)).length,
    txs: txs.length,
    feeStroops,
    feeKnown,
    activeUsers: new Set(txs.map((t) => t.wallet).filter(Boolean)).size,
    invitedUsers: [...invitedFirstActions(allTxs).values()].filter((t) => after(t) && inRange(t)).length,
  };
}

export type Sprint = { start: Date; day: number; length: number; ended: boolean };

/** Where today falls in a sprint that starts on `startYmd` (Philippine date). */
export function sprintProgress(startYmd: string, now: Date, length = 30): Sprint | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(startYmd)) return null;
  const start = new Date(Date.parse(`${startYmd}T00:00:00Z`) - OFFSET_MS);
  if (Number.isNaN(start.getTime())) return null;
  const day = Math.floor((now.getTime() - start.getTime()) / DAY_MS) + 1;
  return { start, day: Math.max(0, Math.min(day, length)), length, ended: day > length };
}

/** Average fee in XLM over the transactions whose fee is known. */
export function avgFeeXlm(feeStroops: number, feeKnown: number): number | null {
  return feeKnown > 0 ? feeStroops / feeKnown / 10_000_000 : null;
}

/** Comma- or space-separated Stellar addresses from an env value. */
export function parseWallets(value: string | undefined): Set<string> {
  return new Set((value ?? "").split(/[\s,]+/).filter((w) => /^G[A-Z2-7]{55}$/.test(w)));
}
