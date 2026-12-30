import { rpc, type FeeBumpTransaction, type Transaction, type xdr } from "@stellar/stellar-sdk";

export type SubmitResult =
  | { status: "confirmed"; hash: string; fee: bigint }
  /** On the network, but it didn't work. The fee was still paid. */
  | { status: "failed"; hash: string; fee: bigint }
  /** Refused before it was accepted, so nothing was paid. */
  | { status: "not-sent"; hash: string; code: string }
  /** No answer yet. It may still go through, so don't build a new one. */
  | { status: "unknown"; hash: string };

type Server = Pick<rpc.Server, "sendTransaction" | "pollTransaction">;
type Settled = Extract<SubmitResult, { status: "confirmed" | "failed" }>;

function settled(hash: string, found: rpc.Api.GetTransactionResponse): Settled | null {
  if (found.status === rpc.Api.GetTransactionStatus.SUCCESS) return { status: "confirmed", hash, fee: found.resultXdr.feeCharged };
  if (found.status === rpc.Api.GetTransactionStatus.FAILED) return { status: "failed", hash, fee: found.resultXdr.feeCharged };
  return null;
}

/** The result of a transaction sent earlier, or null when the network doesn't know it. */
export async function findResult(server: Pick<rpc.Server, "getTransaction">, hash: string): Promise<Settled | null> {
  return settled(hash, await server.getTransaction(hash));
}

/** The network's own code, such as "txBadSeq", also when it is about the transaction inside a fee bump. */
function errorCode(result: xdr.TransactionResult | undefined): string {
  if (result?.result.type === "txFeeBumpInnerFailed") return result.result.innerResultPair.result.result.type;
  return result?.result.type ?? "unknown";
}

/** The hash explorers show, in hex. */
export const txHash = (tx: Transaction | FeeBumpTransaction) => Buffer.from(tx.hash()).toString("hex");

/** Send a signed transaction and wait up to about 40 seconds. Sending the same one twice is safe. */
export async function submit(server: Server, tx: Transaction | FeeBumpTransaction): Promise<SubmitResult> {
  const hash = txHash(tx);
  try {
    const sent = await server.sendTransaction(tx);
    if (sent.status === "ERROR") return { status: "not-sent", hash, code: errorCode(sent.errorResult) };
    if (sent.status === "TRY_AGAIN_LATER") return { status: "not-sent", hash, code: "busy" };
    const final = await server.pollTransaction(hash, { attempts: 40, sleepStrategy: () => 1000 });
    const result = settled(hash, final);
    if (result) return result;
  } catch {
    // The connection dropped, maybe after the network accepted it.
  }
  return { status: "unknown", hash };
}
