/** 1 XLM is 10,000,000 stroops, the smallest unit on Stellar. */
export const STROOPS_PER_XLM = 10_000_000n;

/** "0.2" → 2000000n. Works on the text, so no rounding. Null when it isn't an amount. */
export function xlmToStroops(xlm: string): bigint | null {
  const match = xlm.trim().match(/^(\d{1,12})(?:\.(\d{1,7}))?$/);
  if (!match) return null;
  return BigInt(match[1]) * STROOPS_PER_XLM + BigInt((match[2] ?? "").padEnd(7, "0"));
}

/** 2000000n → "0.2" */
export function stroopsToXlm(stroops: bigint): string {
  const fraction = (stroops % STROOPS_PER_XLM).toString().padStart(7, "0").replace(/0+$/, "");
  return `${stroops / STROOPS_PER_XLM}${fraction ? `.${fraction}` : ""}`;
}
