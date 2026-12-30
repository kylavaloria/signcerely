import type { xdr } from "@stellar/stellar-sdk";

/** Half an XLM. The network locks this for each entry an account holds or sponsors. */
const BASE_RESERVE = 5_000_000n;

/**
 * XLM an account can really spend, in stroops. Every sponsored wallet locks
 * 1 XLM of the sponsor's balance, so the plain balance would look too high.
 */
export function spendable(account: xdr.AccountEntry): bigint {
  const v1 = account.ext.type === "v1" ? account.ext.v1 : null;
  const v2 = v1?.ext.type === "v2" ? v1.ext.v2 : null;
  const entries = 2 + account.numSubEntries + (v2?.numSponsoring ?? 0) - (v2?.numSponsored ?? 0);
  const left = account.balance - BigInt(entries) * BASE_RESERVE - (v1?.liabilities.selling ?? 0n);
  return left > 0n ? left : 0n;
}
