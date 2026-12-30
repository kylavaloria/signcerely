import { Address, type Operation, type Transaction, type xdr } from "@stellar/stellar-sdk";
import { SponsorRejected } from "./rejected.ts";
import type { SponsorSettings } from "./settings.ts";
import { checkExpiry, checkSignature, readTransaction } from "./signed-tx.ts";

/** The contract functions the sponsor pays for, with how many arguments each takes. */
const FUNCTIONS = { approve: 4, sign: 6, decline: 4 } as const;
export type SponsoredFunction = keyof typeof FUNCTIONS;

/** A signed transaction that passed every check that needs no network. */
export type SignedCall = {
  tx: Transaction;
  fn: SponsoredFunction;
  wallet: string;
  docId: string; // hex, 32 bytes
  slot: number;
  inviteProof: Buffer; // 64 bytes
};

const notAllowed = () => new SponsorRejected("not-allowed", "Only approving, signing or declining a document can be sponsored.");

/** The one contract call in the transaction. Anything else is refused. */
function contractCall(settings: SponsorSettings, tx: Transaction) {
  const op = tx.operations[0] as Operation.InvokeHostFunction | undefined;
  if (tx.operations.length !== 1 || op?.type !== "invokeHostFunction" || op.source) throw notAllowed();
  if (op.func.type !== "hostFunctionTypeInvokeContract") throw notAllowed();
  const call = op.func.invokeContract;
  if (Address.fromScAddress(call.contractAddress).toString() !== settings.contractId) throw notAllowed();
  const fn = call.functionName.toString();
  if (!Object.hasOwn(FUNCTIONS, fn)) throw notAllowed();
  return { op, call, fn: fn as SponsoredFunction };
}

function readArgs(fn: SponsoredFunction, args: readonly xdr.ScVal[]) {
  const [wallet, docId, slot, proof] = args;
  if (
    args.length !== FUNCTIONS[fn] ||
    wallet.type !== "scvAddress" ||
    docId.type !== "scvBytes" ||
    slot.type !== "scvU32" ||
    proof.type !== "scvBytes"
  ) {
    throw notAllowed();
  }
  const docIdBytes = Buffer.from(docId.bytes.toBytes());
  const inviteProof = Buffer.from(proof.bytes.toBytes());
  if (docIdBytes.length !== 32 || inviteProof.length !== 64) throw notAllowed();
  return {
    wallet: Address.fromScAddress(wallet.address).toString(),
    docId: docIdBytes.toString("hex"),
    slot: slot.u32,
    inviteProof,
  };
}

/** The only permission allowed is the wallet's own, for this exact call and nothing under it. */
function checkPermission(op: Operation.InvokeHostFunction, call: xdr.InvokeContractArgs): void {
  const [entry] = op.auth ?? [];
  const root = entry?.rootInvocation;
  const ok =
    op.auth?.length === 1 &&
    entry.credentials.type === "sorobanCredentialsSourceAccount" &&
    root.function.type === "sorobanAuthorizedFunctionTypeContractFn" &&
    root.function.contractFn.toXDR("base64") === call.toXDR("base64") &&
    root.subInvocations.length === 0;
  if (!ok) throw new SponsorRejected("extra-permission", "This transaction asks for a permission it doesn’t need.");
}

/** Check a wallet-signed transaction without using the network. */
export function readSignedCall(settings: SponsorSettings, signedXdr: string, now = new Date()): SignedCall {
  const tx = readTransaction(settings, signedXdr);
  if (!tx) throw notAllowed();
  const { op, call, fn } = contractCall(settings, tx);
  const args = readArgs(fn, call.args);
  if (args.wallet !== tx.source) {
    throw new SponsorRejected("wrong-wallet", "This transaction comes from a different wallet.");
  }
  checkExpiry(tx, now);
  checkPermission(op, call);
  checkSignature(tx, args.wallet);
  return { tx, fn, ...args };
}
