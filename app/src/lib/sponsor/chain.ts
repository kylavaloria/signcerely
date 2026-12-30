import type { Transaction, rpc } from "@stellar/stellar-sdk";
import { getChainDocument, inviteMessage, server } from "../stellar/contract.ts";
import type { SponsorSettings } from "./settings.ts";

/** What the sponsor reads from the network. Tests pass their own. */
export type SponsorChain = {
  /** Public invite key per slot, or null when the document isn't on the contract. */
  inviteKeys(docId: string): Promise<Uint8Array[] | null>;
  /** The exact bytes this slot's invite proof must sign for this wallet. */
  inviteMessage(docId: string, slot: number, wallet: string): Promise<Uint8Array>;
  simulate(tx: Transaction): Promise<rpc.Api.SimulateTransactionResponse>;
};

const NOT_FOUND = /Error\(Contract, #2\)/;

export function sponsorChain(settings: SponsorSettings): SponsorChain {
  return {
    async inviteKeys(docId) {
      try {
        return (await getChainDocument(settings, docId)).invite_keys as Uint8Array[];
      } catch (e) {
        if (e instanceof Error && NOT_FOUND.test(e.message)) return null;
        throw e;
      }
    },
    inviteMessage: (docId, slot, wallet) => inviteMessage(settings, docId, slot, wallet),
    simulate: (tx) => server(settings).simulateTransaction(tx),
  };
}
