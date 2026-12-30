/** One use of the sponsor. `txHash` is the hash of the transaction the person signed, in hex. */
export type SponsoredUse = { txHash: string; kind: "account" | "call"; docId: string; slot: number; wallet: string };

export type Limits = { documentLimit: number; dailyLimit: number };

/** `already`: this transaction holds a place from an earlier try, so it isn't counted again. */
export type Reservation = "reserved" | "already" | "document-limit" | "daily-limit";

/** Keeps count of what the sponsor pays for. */
export type SponsorLedger = {
  /** Count and take a place in one step, so simultaneous requests can't pass a limit. */
  reserve(use: SponsoredUse, limits: Limits): Promise<Reservation>;
  /** The transaction reached the network. `sentHash` is its hash there and `fee` is in stroops. */
  record(txHash: string, payment: { sentHash: string; fee: bigint; ok: boolean }): Promise<void>;
  /** The network never accepted it, so give the place back. */
  release(txHash: string): Promise<void>;
};

/** The day in the Philippines, as a number that goes up by 1 at midnight there. */
const day = (time: Date) => Math.floor((time.getTime() + 8 * 60 * 60 * 1000) / 86_400_000);

/** Keeps count in memory, for scripts and tests. The app keeps it in the database. */
export function memoryLedger(now = () => new Date()): SponsorLedger {
  const uses = new Map<string, { docId: string; day: number; sent?: boolean }>();
  return {
    async reserve(use, limits) {
      if (uses.has(use.txHash)) return "already";
      const all = [...uses.values()];
      const today = day(now());
      if (all.filter((u) => u.docId === use.docId).length >= limits.documentLimit) return "document-limit";
      if (all.filter((u) => u.day === today).length >= limits.dailyLimit) return "daily-limit";
      uses.set(use.txHash, { docId: use.docId, day: today });
      return "reserved";
    },
    async record(txHash) {
      const use = uses.get(txHash);
      if (use) use.sent = true;
    },
    async release(txHash) {
      if (!uses.get(txHash)?.sent) uses.delete(txHash);
    },
  };
}
