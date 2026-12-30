import { rpc, type Transaction, type xdr } from "@stellar/stellar-sdk";
import type { SponsorChain } from "./chain.ts";
import { SponsorRejected } from "./rejected.ts";

const encode = (keys: readonly xdr.LedgerKey[]) => keys.map((key) => key.toXDR("base64"));

/**
 * Run the call without sending it, so the sponsor doesn't pay for something the
 * contract would refuse. A simulation works out for itself which records the
 * call touches, so also check that the transaction lists them. Without that, a
 * transaction could pass here and still fail, and cost a fee, on the network.
 */
export async function checkSimulation(chain: SponsorChain, tx: Transaction): Promise<void> {
  const sim = await chain.simulate(tx);
  if (rpc.Api.isSimulationError(sim)) {
    const code = sim.error.match(/Error\(Contract, #(\d+)\)/)?.[1];
    throw new SponsorRejected("would-fail", `The contract would refuse this${code ? ` (error ${code})` : ""}.`);
  }
  if (rpc.Api.isSimulationRestore(sim)) {
    throw new SponsorRejected("would-fail", "This document’s record has to be restored on the network first.");
  }
  const envelope = tx.toEnvelope();
  const ext = envelope.type === "envelopeTypeTx" ? envelope.value.tx.ext : null;
  const listed = ext?.type === "sorobanData" ? ext.sorobanData.resources.footprint : { readOnly: [], readWrite: [] };
  const canWrite = new Set(encode(listed.readWrite));
  const canRead = new Set([...canWrite, ...encode(listed.readOnly)]);
  const complete =
    encode(sim.transactionData.getReadWrite()).every((key) => canWrite.has(key)) &&
    encode(sim.transactionData.getReadOnly()).every((key) => canRead.has(key));
  if (!complete) {
    throw new SponsorRejected("would-fail", "The document changed while this was being signed. Please try again.");
  }
}
