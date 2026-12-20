import { InfoIcon } from "./icons";

/** Shown on the setup steps of a bulk send. */
export function BatchNote({ title, count, what }: { title: string; count: number; what: string }) {
  return (
    <p className="note" role="status" style={{ background: "var(--blue-tint)", border: 0 }}>
      <InfoIcon color="#1F6FD6" />
      <span>
        <strong>Bulk send: {title}.</strong> {what} {count === 1 ? "the 1 document" : `all ${count} documents`} in this bulk send.
      </span>
    </p>
  );
}
