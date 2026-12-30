import type { FeeBumpTransaction, Transaction } from "@stellar/stellar-sdk";
import { prepareAccount, signAccount } from "./account.ts";
import { sponsorChain, type SponsorChain } from "./chain.ts";
import { wrapWithSponsor } from "./fee-bump.ts";
import { fallback, takePlace, type Fallback } from "./fallback.ts";
import type { InviteClaim } from "./invite.ts";
import type { SponsorKey } from "./key.ts";
import type { SponsoredUse, SponsorLedger } from "./ledger.ts";
import { SponsorRejected, type RejectReason } from "./rejected.ts";
import { sendAccount } from "./send-account.ts";
import type { SponsorSettings } from "./settings.ts";
import { readSignedCall } from "./signed-call.ts";
import { sponsorCall } from "./sponsor-call.ts";
import { txHash, type SubmitResult } from "./submit.ts";

/** What the sponsor paid. `hash` is the transaction on the network and `fee` is in stroops. */
export type Payment = { hash: string; fee: bigint };

export type SponsorResult =
  /** Done. `payment` is null when the wallet already had an account, so nothing was paid. */
  | { status: "sponsored"; payment: Payment | null }
  /** The sponsor can't pay now, but the wallet can send its signed transaction itself. */
  | Extract<Fallback, { status: "pay-own-fee" }>
  /** `cause` is for the server's log, not for the person. */
  | { status: "try-later"; message: string; cause?: unknown }
  /** `payment` is set when it failed on the network and the fee was still charged. */
  | { status: "rejected"; reason: RejectReason; message: string; payment?: Payment };

export type PreparedAccount =
  /** The transaction for the person's wallet to sign. */
  | { status: "ready"; xdr: string }
  /** The wallet already has an account. Go straight to signing. */
  | { status: "not-needed" }
  | Exclude<SponsorResult, { status: "sponsored" }>;

const NO_ANSWER = "The network hasn’t confirmed this yet. Please try again in a minute.";
const OFFLINE = "Stellar can’t be reached right now. Please try again in a minute.";

/** Turn a refusal into a result. Anything else, such as a network problem, means try later. */
async function orRefuse<T>(run: () => Promise<T>): Promise<T | Extract<SponsorResult, { status: "rejected" | "try-later" }>> {
  try {
    return await run();
  } catch (e) {
    if (e instanceof SponsorRejected) return { status: "rejected", reason: e.reason, message: e.message };
    return { status: "try-later", message: OFFLINE, cause: e };
  }
}

/** Why the network refused a call before charging anything, in plain words. */
function refused(code: string): SponsorResult {
  if (code === "txTooLate") {
    return { status: "rejected", reason: "expired", message: "This transaction has expired. Please approve it again." };
  }
  if (code === "txBadSeq") {
    return { status: "try-later", message: "Another transaction from this wallet went first. Please approve it again." };
  }
  return { status: "try-later", message: OFFLINE, cause: new Error(`The network answered ${code}.`) };
}

/**
 * The sponsor: pays network fees for invited people who hold no XLM.
 * No Next.js imports, so the app, scripts and tests all use this module.
 */
export function sponsorService(settings: SponsorSettings, ledger: SponsorLedger, chain: SponsorChain = sponsorChain(settings)) {
  /** The payment already happened, so a problem with the record must not hide it. The place stays counted. */
  async function record(use: SponsoredUse, payment: Payment, ok: boolean) {
    await ledger.record(use.txHash, { sentHash: payment.hash, fee: payment.fee, ok }).catch(() => {});
  }

  async function deliver(use: SponsoredUse, tx: FeeBumpTransaction): Promise<SponsorResult> {
    let sent: SubmitResult = await chain.submit(tx);
    // A second copy is refused once the first one went through. That is still a success.
    if (sent.status === "not-sent") sent = (await chain.find(sent.hash)) ?? sent;
    if (sent.status === "unknown") return { status: "try-later", message: NO_ANSWER };
    if (sent.status === "not-sent") {
      await ledger.release(use.txHash);
      return refused(sent.code);
    }
    const payment = { hash: sent.hash, fee: sent.fee };
    await record(use, payment, sent.status === "confirmed");
    if (sent.status === "confirmed") return { status: "sponsored", payment };
    return { status: "rejected", reason: "would-fail", message: "This didn’t go through on the network. Please try again.", payment };
  }

  async function payFor(use: SponsoredUse, ownTx: Transaction | null, send: () => Promise<SponsorResult>): Promise<SponsorResult> {
    const place = await takePlace(settings, chain, ledger, use);
    if (place === "reserved" || place === "already") return send();
    return fallback(chain, place, use.wallet, ownTx);
  }

  return {
    /** Step 1 for a wallet with no account: the transaction its owner has to sign. `source` can be another sending account. */
    prepareAccount(claim: InviteClaim, source?: SponsorKey): Promise<PreparedAccount> {
      return orRefuse(async () => {
        const tx = await prepareAccount(settings, chain, claim, source);
        return tx ? { status: "ready" as const, xdr: tx.toXDR() } : { status: "not-needed" as const };
      });
    },

    /** Step 2: check the signed account creation, sign it as the sponsor and send it. */
    createAccount(signedXdr: string, claim: InviteClaim, source?: SponsorKey): Promise<SponsorResult> {
      return orRefuse<SponsorResult>(async () => {
        const tx = await signAccount(settings, chain, signedXdr, claim, source);
        if (!tx) return { status: "sponsored", payment: null };
        const { docId, slot, wallet } = claim;
        const use: SponsoredUse = { txHash: txHash(tx), kind: "account", docId, slot, wallet };
        return payFor(use, null, async () => {
          const result = await sendAccount(chain, tx, wallet);
          if (result.status === "created") {
            const payment = { hash: result.hash, fee: result.fee };
            await record(use, payment, true);
            return { status: "sponsored", payment };
          }
          if (result.unused) await ledger.release(use.txHash);
          if (result.status === "try-again") return { status: "try-later", message: result.message };
          if (result.payment) await record(use, result.payment, false);
          return { status: "sponsored", payment: result.payment ?? null };
        });
      });
    },

    /** Pay the fee of an approve, sign or decline call that the person already signed. */
    async sponsorCall(signedXdr: string): Promise<SponsorResult> {
      const result = await orRefuse<SponsorResult>(async () => {
        const { call, tx } = await sponsorCall(settings, chain, signedXdr);
        const { docId, slot, wallet } = call;
        const use: SponsoredUse = { txHash: txHash(call.tx), kind: "call", docId, slot, wallet };
        return payFor(use, call.tx, () => deliver(use, tx));
      });
      if (result.status !== "rejected" || result.reason !== "would-fail" || result.payment) return result;
      // The contract refuses a call it already accepted, so check if this one went through before.
      return orRefuse<SponsorResult>(async () => {
        const earlier = await chain.find(txHash(wrapWithSponsor(settings, readSignedCall(settings, signedXdr).tx)));
        return earlier?.status === "confirmed" ? { status: "sponsored", payment: { hash: earlier.hash, fee: earlier.fee } } : result;
      });
    },
  };
}
