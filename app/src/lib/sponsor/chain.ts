import type { FeeBumpTransaction, Transaction, rpc } from "@stellar/stellar-sdk";
import { getChainDocument, inviteMessage, server } from "../stellar/contract.ts";
import { spendable } from "./balance.ts";
import type { SponsorSettings } from "./settings.ts";
import { findResult, submit, type SubmitResult } from "./submit.ts";

export type SponsorDocument = {
  /** Public invite key per slot. */
  inviteKeys: Uint8Array[];
  /** False once it is completed, declined or cancelled. */
  pending: boolean;
};

export type SponsorAccount = { sequence: string; spendable: bigint };

/** What the sponsor needs from the network. Tests pass their own. */
export type SponsorChain = {
  /** Null when the document isn't on the contract. */
  document(docId: string): Promise<SponsorDocument | null>;
  /** The exact bytes this slot's invite proof must sign for this wallet. */
  inviteMessage(docId: string, slot: number, wallet: string): Promise<Uint8Array>;
  /** Null when the account isn't on the network. `spendable` is in stroops. */
  account(address: string): Promise<SponsorAccount | null>;
  simulate(tx: Transaction): Promise<rpc.Api.SimulateTransactionResponse>;
  /** Send a transaction and wait for the result. */
  submit(tx: Transaction | FeeBumpTransaction): Promise<SubmitResult>;
  /** The result of a transaction sent earlier, or null when the network doesn't know it. */
  find(hash: string): Promise<SubmitResult | null>;
};

const NOT_FOUND = /Error\(Contract, #2\)/;

export function sponsorChain(settings: SponsorSettings): SponsorChain {
  return {
    async document(docId) {
      try {
        const doc = await getChainDocument(settings, docId);
        return { inviteKeys: doc.invite_keys as Uint8Array[], pending: Number(doc.status) === 0 };
      } catch (e) {
        if (e instanceof Error && NOT_FOUND.test(e.message)) return null;
        throw e;
      }
    },
    inviteMessage: (docId, slot, wallet) => inviteMessage(settings, docId, slot, wallet),
    async account(address) {
      try {
        const entry = await server(settings).getAccountEntry(address);
        return { sequence: entry.seqNum.toString(), spendable: spendable(entry) };
      } catch (e) {
        if (e instanceof Error && /not found/i.test(e.message)) return null;
        throw e;
      }
    },
    simulate: (tx) => server(settings).simulateTransaction(tx),
    submit: (tx) => submit(server(settings), tx),
    find: (hash) => findResult(server(settings), hash),
  };
}
