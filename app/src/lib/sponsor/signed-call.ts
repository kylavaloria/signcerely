import {
  Address,
  FeeBumpTransaction,
  TransactionBuilder,
  type Operation,
  type Transaction,
  type xdr,
} from "@stellar/stellar-sdk";
import { SponsorRejected } from "./rejected.ts";
import type { SponsorSettings } from "./settings.ts";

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

function parse(settings: SponsorSettings, signedXdr: string): Transaction {
  let tx: Transaction | FeeBumpTransaction;
  try {
    tx = TransactionBuilder.fromXDR(signedXdr, settings.networkPassphrase);
  } catch {
    throw new SponsorRejected("unreadable", "The transaction couldn’t be read.");
  }
  if (tx instanceof FeeBumpTransaction) throw notAllowed();
  return tx;
}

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

/** Check a wallet-signed transaction without using the network. */
export function readSignedCall(settings: SponsorSettings, signedXdr: string): SignedCall {
  const tx = parse(settings, signedXdr);
  const { call, fn } = contractCall(settings, tx);
  const args = readArgs(fn, call.args);
  if (args.wallet !== tx.source) {
    throw new SponsorRejected("wrong-wallet", "This transaction comes from a different wallet.");
  }
  return { tx, fn, ...args };
}
