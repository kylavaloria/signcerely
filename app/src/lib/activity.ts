export type ActivityEvent = {
  kind: string;
  created_at: string;
  tx_hash: string | null;
  signer_id: string | null;
  detail: unknown;
};

/** The note someone left when they declined or cancelled, if any. */
export function reasonOf(e: ActivityEvent): string | null {
  if (e.kind !== "declined" && e.kind !== "cancelled") return null;
  return (e.detail as { reason?: string } | null)?.reason || null;
}

/** Steps about one person that only the sender and that person should see. */
const PRIVATE = ["invited", "viewed", "reminder_sent"];

/**
 * What an invited person may see of a document's timeline: the main steps, and
 * everything about themselves. Someone else's reason for declining was written
 * for the sender, so it's left out.
 */
export function activityFor(events: ActivityEvent[], signerId: string): ActivityEvent[] {
  return events
    .filter((e) => e.signer_id === signerId || !PRIVATE.includes(e.kind))
    .map((e) => (e.kind === "declined" && e.signer_id !== signerId ? { ...e, detail: null } : e));
}
