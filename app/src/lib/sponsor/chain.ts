import type { Transaction, rpc } from "@stellar/stellar-sdk";
import { getChainDocument, inviteMessage, server } from "../stellar/contract.ts";
import type { SponsorSettings } from "./settings.ts";

export type SponsorDocument = {
  /** Public invite key per slot. */
  inviteKeys: Uint8Array[];
  /** False once it is completed, declined or cancelled. */
  pending: boolean;
};

/** What the sponsor reads from the network. Tests pass their own. */
export type SponsorChain = {
  /** Null when the document isn't on the contract. */
  document(docId: string): Promise<SponsorDocument | null>;
  /** The exact bytes this slot's invite proof must sign for this wallet. */
  inviteMessage(docId: string, slot: number, wallet: string): Promise<Uint8Array>;
  simulate(tx: Transaction): Promise<rpc.Api.SimulateTransactionResponse>;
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
    simulate: (tx) => server(settings).simulateTransaction(tx),
  };
}
