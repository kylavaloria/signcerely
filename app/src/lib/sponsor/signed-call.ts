import {
  Address,
  FeeBumpTransaction,
  Keypair,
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

/** Longest time a transaction may stay valid, in seconds. The app itself uses 5 to 30 minutes. */
const MAX_VALID_FOR = 60 * 60;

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

function checkExpiry(tx: Transaction, now: Date): void {
  const expires = Number(tx.timeBounds?.maxTime ?? 0);
  const left = expires - now.getTime() / 1000;
  if (!expires || left <= 0 || left > MAX_VALID_FOR) {
    throw new SponsorRejected("expired", "This transaction has expired or has no valid expiry. Please try again.");
  }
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

/**
 * The wallet must have signed exactly this transaction for our network. The
 * transaction doesn't carry the network's name, but the signed hash does, so a
 * transaction for another network fails here too.
 */
function checkSignature(tx: Transaction): void {
  const [signature] = tx.signatures;
  let valid = false;
  try {
    valid = tx.signatures.length === 1 && Keypair.fromPublicKey(tx.source).verify(tx.hash(), signature.signature.toBytes());
  } catch {
    // A malformed signature is just an invalid one.
  }
  if (!valid) throw new SponsorRejected("bad-signature", "The wallet’s signature isn’t valid for this transaction.");
}

/** Check a wallet-signed transaction without using the network. */
export function readSignedCall(settings: SponsorSettings, signedXdr: string, now = new Date()): SignedCall {
  const tx = parse(settings, signedXdr);
  const { op, call, fn } = contractCall(settings, tx);
  const args = readArgs(fn, call.args);
  if (args.wallet !== tx.source) {
    throw new SponsorRejected("wrong-wallet", "This transaction comes from a different wallet.");
  }
  checkExpiry(tx, now);
  checkPermission(op, call);
  checkSignature(tx);
  return { tx, fn, ...args };
}
