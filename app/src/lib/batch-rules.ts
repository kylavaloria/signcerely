/** Bulk send rules shared by the browser and the server (no I/O here). */

export const MAX_BATCH = 50;

export type QueueState = "ready" | "waiting" | "signed" | "closed";

/**
 * Where one document in a signer's queue stands for them:
 *  ready   – they can sign it now
 *  waiting – signing in order and someone before them hasn't signed yet
 *  signed  – they already signed it
 *  closed  – the document stopped (declined, cancelled) before they signed
 */
export function queueState(input: {
  docStatus: string;
  inOrder: boolean;
  mySlot: number;
  slots: { slot: number; status: string }[];
}): QueueState {
  const mine = input.slots.find((s) => s.slot === input.mySlot);
  if (mine?.status === "signed") return "signed";
  if (input.docStatus !== "pending" || mine?.status === "declined") return "closed";
  if (input.inOrder && input.slots.some((s) => s.slot < input.mySlot && s.status !== "signed")) return "waiting";
  return "ready";
}

/** Which signing slots get emailed when a batch is first sent. */
export function firstEmailSlots(inOrder: boolean, slots: number[]): number[] {
  if (!inOrder) return [...slots].sort((a, b) => a - b);
  return slots.length ? [Math.min(...slots)] : [];
}

/** Bulk send copies one set of boxes to every file, so the files must match. */
export function layoutProblem(files: { name: string; pageCount: number }[]): string | null {
  if (files.length < 2) return "Add at least 2 PDFs for a bulk send.";
  if (files.length > MAX_BATCH) return `You can send up to ${MAX_BATCH} documents at once.`;
  const first = files[0].pageCount;
  const odd = files.find((f) => f.pageCount !== first);
  if (odd) {
    return `All files need the same number of pages. ${files[0].name} has ${first}, ${odd.name} has ${odd.pageCount}.`;
  }
  return null;
}

/** Default document title from a file name: "cert_juan-dela-cruz.pdf" → "cert juan-dela-cruz". */
export function titleFromFilename(name: string): string {
  return name
    .replace(/\.pdf$/i, "")
    .replace(/[_]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 200);
}

/** "cert-signed.pdf" twice → "cert-signed.pdf", "cert-signed-2.pdf". */
export function uniqueNames(names: string[]): string[] {
  const used = new Map<string, number>();
  return names.map((n) => {
    const k = n.toLowerCase();
    const c = (used.get(k) ?? 0) + 1;
    used.set(k, c);
    return c === 1 ? n : n.replace(/\.pdf$/i, `-${c}.pdf`);
  });
}
