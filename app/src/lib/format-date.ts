/** "Jan 5, 2027, 3:04 PM", or empty when there is no date. */
export const formatDateTime = (iso: string | null) =>
  iso
    ? new Date(iso).toLocaleString("en-US", { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" })
    : "";
