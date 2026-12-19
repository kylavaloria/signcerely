import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { SiteHeader } from "@/components/SiteHeader";
import { avgFeeXlm, computeBuckets, computeTotals, excludeWallets, sprintProgress, type Bucket, type Period } from "@/lib/metrics";
import { backfillFees, isAdmin, loadMetricsInput, sprintStart, testWallets } from "@/lib/metrics-data";
import { requireUser } from "@/lib/profile";
import { noIndex } from "@/lib/site";

export const metadata: Metadata = { title: "Metrics · Signcerely", robots: noIndex };
export const dynamic = "force-dynamic";

const TARGET_USERS = 50;
const TARGET_TXS = 300;
const PERIODS: { value: Period; label: string }[] = [
  { value: "day", label: "Daily" },
  { value: "week", label: "Weekly" },
  { value: "month", label: "Monthly" },
];

const xlm = (v: number | null) => (v === null ? "—" : `${v.toFixed(v < 0.01 ? 5 : 4)} XLM`);
const fmtDate = (d: Date) => d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "Asia/Manila" });

export default async function MetricsPage({ searchParams }: { searchParams: Promise<{ period?: string; tests?: string }> }) {
  const user = await requireUser();
  if (!isAdmin(user.wallet_address)) notFound();

  const sp = await searchParams;
  const period: Period = sp.period === "week" || sp.period === "month" ? sp.period : "day";
  const includeTests = sp.tests === "include";
  const href = (p: Partial<{ period: Period; tests: boolean }>) => {
    const q = new URLSearchParams();
    const per = p.period ?? period;
    const inc = p.tests ?? includeTests;
    if (per !== "day") q.set("period", per);
    if (inc) q.set("tests", "include");
    const s = q.toString();
    return `/admin/metrics${s ? `?${s}` : ""}`;
  };

  const raw = await loadMetricsInput();
  const unknownFees = await backfillFees(raw);
  const tests = testWallets();
  const input = includeTests ? raw : excludeWallets(raw, tests);
  const now = new Date();
  const buckets = computeBuckets(input, period, now);
  const allTime = computeTotals(input);
  const startYmd = sprintStart();
  const sprint = startYmd ? sprintProgress(startYmd, now) : null;
  const sinceStart = sprint ? computeTotals(input, sprint.start) : null;
  const rows = [...buckets].reverse();
  const max = (pick: (b: Bucket) => number) => Math.max(1, ...buckets.map(pick));

  return (
    <div style={{ minHeight: "100vh" }}>
      <SiteHeader user={{ name: user.full_name, wallet: user.wallet_address }} />
      <main className="metrics" style={{ maxWidth: 1200, margin: "0 auto", padding: "40px 24px 80px", display: "flex", flexDirection: "column", gap: 24 }}>
        <div style={{ display: "flex", flexWrap: "wrap", alignItems: "flex-end", justifyContent: "space-between", gap: 16 }}>
          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            <h1 className="h" style={{ fontSize: 40, fontWeight: 700 }}>
              Metrics
            </h1>
            <p className="help">Only admins can see this page. Times are Philippine time; weeks start on Monday.</p>
          </div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 10, alignItems: "center" }}>
            <nav className="metrics-tabs" aria-label="Group by">
              {PERIODS.map((p) => (
                <Link key={p.value} href={href({ period: p.value })} className={p.value === period ? "on" : undefined} aria-current={p.value === period ? "page" : undefined}>
                  {p.label}
                </Link>
              ))}
            </nav>
            <Link href={href({ tests: !includeTests })} className="btn btn-secondary" style={{ minHeight: 40 }}>
              {includeTests ? "Exclude test wallets" : "Include test wallets"}
            </Link>
          </div>
        </div>

        <p className="help" style={{ marginTop: -12 }}>
          {includeTests
            ? "Showing everything, including test wallets."
            : tests.size
              ? `Leaving out ${tests.size} test wallet${tests.size === 1 ? "" : "s"}.`
              : "No test wallets set (METRICS_TEST_WALLETS)."}
        </p>

        <section className="card" style={{ padding: 24, display: "flex", flexDirection: "column", gap: 18 }}>
          <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", gap: 8, alignItems: "baseline" }}>
            <h2 className="h" style={{ fontSize: 22, fontWeight: 700 }}>
              KPI progress
            </h2>
            {sprint ? (
              <span className="help">
                {sprint.day === 0 ? `Starts ${fmtDate(sprint.start)}` : sprint.ended ? `Ended · started ${fmtDate(sprint.start)}` : `Day ${sprint.day} of ${sprint.length} · started ${fmtDate(sprint.start)}`}
              </span>
            ) : (
              <span className="help">Set METRICS_SPRINT_START (YYYY-MM-DD) to track the 30 days.</span>
            )}
          </div>
          {sinceStart ? (
            <div className="metrics-kpis">
              <Progress label="Users (sign-ups)" value={sinceStart.signups} target={TARGET_USERS} />
              <Progress label="Testnet transactions" value={sinceStart.txs} target={TARGET_TXS} />
            </div>
          ) : null}
        </section>

        <section className="metrics-tiles" aria-label="All-time totals">
          <Tile label="Sign-ups" value={allTime.signups} />
          <Tile label="Documents signed" value={allTime.docsSigned} />
          <Tile label="Testnet transactions" value={allTime.txs} />
          <Tile
            label="Avg fee per transaction"
            value={xlm(avgFeeXlm(allTime.feeStroops, allTime.feeKnown))}
            note={allTime.feeKnown < allTime.txs ? `From ${allTime.feeKnown} of ${allTime.txs} transactions` : undefined}
          />
        </section>

        <section className="card" style={{ padding: 0, overflow: "hidden" }}>
          <div style={{ overflowX: "auto" }}>
            <table className="metrics-table">
              <caption className="visually-hidden">Metrics by {period}</caption>
              <thead>
                <tr>
                  <th scope="col">{period === "day" ? "Day" : period === "week" ? "Week" : "Month"}</th>
                  <th scope="col">Sign-ups</th>
                  <th scope="col">Documents signed</th>
                  <th scope="col">Testnet transactions</th>
                  <th scope="col">Avg fee / tx</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((b) => (
                  <tr key={b.key}>
                    <th scope="row">{b.label}</th>
                    <Cell value={b.signups} max={max((x) => x.signups)} />
                    <Cell value={b.docsSigned} max={max((x) => x.docsSigned)} />
                    <Cell value={b.txs} max={max((x) => x.txs)} />
                    <td className="mono">{xlm(avgFeeXlm(b.feeStroops, b.feeKnown))}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <details className="card metrics-more">
          <summary>More data</summary>
          <div style={{ display: "flex", flexDirection: "column", gap: 16, paddingTop: 16 }}>
            <div className="metrics-tiles">
              <Tile label="Active users" value={allTime.activeUsers} note="Wallets with at least one transaction" />
              <Tile label="Joined through an invite" value={allTime.invitedUsers} note="First action was signing someone else’s document" />
            </div>
            <div style={{ overflowX: "auto" }}>
              <table className="metrics-table">
                <thead>
                  <tr>
                    <th scope="col">{period === "day" ? "Day" : period === "week" ? "Week" : "Month"}</th>
                    <th scope="col">Active users</th>
                    <th scope="col">Joined through an invite</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((b) => (
                    <tr key={b.key}>
                      <th scope="row">{b.label}</th>
                      <Cell value={b.activeUsers} max={max((x) => x.activeUsers)} />
                      <Cell value={b.invitedUsers} max={max((x) => x.invitedUsers)} />
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </details>

        <div className="help" style={{ display: "flex", flexDirection: "column", gap: 4 }}>
          <p>Sign-ups: new profiles. Documents signed: documents completed by every signer. Testnet transactions: unique on-chain transactions the app submitted (send, sign, decline, cancel).</p>
          <p>
            Fees are the amount the network actually charged.
            {unknownFees > 0 ? ` ${unknownFees} older transaction${unknownFees === 1 ? " has" : "s have"} no fee yet; reload to look up more.` : ""}
          </p>
        </div>
      </main>
    </div>
  );
}

function Progress({ label, value, target }: { label: string; value: number; target: number }) {
  const pct = Math.min(100, Math.round((value / target) * 100));
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
      <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
        <span style={{ fontWeight: 600 }}>{label}</span>
        <span className="mono">
          {value} / {target}
        </span>
      </div>
      <div className="metrics-bar" role="progressbar" aria-label={label} aria-valuenow={value} aria-valuemin={0} aria-valuemax={target}>
        <span style={{ width: `${pct}%` }} />
      </div>
      <span className="help">{pct}%</span>
    </div>
  );
}

function Tile({ label, value, note }: { label: string; value: number | string; note?: string }) {
  return (
    <div className="card" style={{ padding: 20, display: "flex", flexDirection: "column", gap: 6 }}>
      <span className="help" style={{ fontWeight: 600 }}>
        {label}
      </span>
      <span className="h" style={{ fontSize: typeof value === "number" ? 36 : 24, fontWeight: 700 }}>
        {value}
      </span>
      {note ? <span className="help">{note}</span> : null}
    </div>
  );
}

function Cell({ value, max }: { value: number; max: number }) {
  return (
    <td>
      <span className="metrics-cell">
        <span className="mono">{value}</span>
        <span className="metrics-mini" aria-hidden="true">
          <span style={{ width: `${(value / max) * 100}%` }} />
        </span>
      </span>
    </td>
  );
}
