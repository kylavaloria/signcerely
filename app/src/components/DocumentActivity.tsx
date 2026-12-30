import { CommentToggle } from "@/components/CommentToggle";
import { reasonOf, type ActivityEvent } from "@/lib/activity";
import { formatDateTime } from "@/lib/format-date";
import { explorerUrl } from "@/lib/stellar/explorer";

/** A document's timeline: who did what and when, with a link for each step recorded on Stellar. */
export function DocumentActivity({
  events,
  signers,
  cancelledBy,
}: {
  events: ActivityEvent[];
  signers: { id: string; invited_name: string }[];
  /** Who the reader should see as cancelling: "You" or the sender's name. */
  cancelledBy: string;
}) {
  const nameOf = (sid: string | null) => signers.find((s) => s.id === sid)?.invited_name ?? "";
  const who = (sid: string | null) => <strong>{nameOf(sid)}</strong>;
  const EVENT: Record<string, (sid: string | null) => React.ReactNode> = {
    created: () => "Recorded on Stellar",
    sent: () => "Sent for signing",
    invited: (sid) => <>{who(sid)} was invited</>,
    viewed: (sid) => <>{who(sid)} opened the document</>,
    signed: (sid) => <>{who(sid)} signed</>,
    declined: (sid) => <>{who(sid)} declined</>,
    cancelled: () => `${cancelledBy} cancelled the document`,
    completed: () => "Completed",
    reminder_sent: (sid) => <>Reminder sent to {who(sid)}</>,
  };

  return (
    <section className="card" aria-labelledby="act" style={{ padding: "20px 24px", boxShadow: "none", display: "flex", flexDirection: "column", gap: 12 }}>
      <h2 id="act" style={{ fontSize: 16 }}>
        Activity
      </h2>
      <ol style={{ listStyle: "none", padding: 0, display: "flex", flexDirection: "column", gap: 10 }}>
        {events.map((e, i) => {
          const reason = reasonOf(e);
          return (
            <li key={i} style={{ display: "flex", gap: 12, fontSize: 14.5 }}>
              <span className="help" style={{ minWidth: 170 }}>
                {formatDateTime(e.created_at)}
              </span>
              <span style={{ flex: 1 }}>
                {EVENT[e.kind]?.(e.signer_id) ?? e.kind}
                {e.tx_hash && (
                  <>
                    {" · "}
                    <a href={explorerUrl(`tx/${e.tx_hash}`)} target="_blank" rel="noopener noreferrer">
                      transaction
                    </a>
                  </>
                )}
                {reason && (
                  <>
                    {" · "}
                    <CommentToggle comment={reason} />
                  </>
                )}
              </span>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
