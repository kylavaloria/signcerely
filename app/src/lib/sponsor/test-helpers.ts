import {
  Account,
  Address,
  Contract,
  Keypair,
  Networks,
  Operation,
  SorobanDataBuilder,
  TransactionBuilder,
  xdr,
  type rpc,
} from "@stellar/stellar-sdk";
import type { SponsorChain } from "./chain";
import { ROLE_CONTRACT_ID, sponsorSettings, type SponsorSettings } from "./settings";
import { txHash } from "./submit";

/** Made-up wallets, documents and transactions for the sponsor tests. */

export const settings: SponsorSettings = sponsorSettings({
  NEXT_PUBLIC_STELLAR_NETWORK: "testnet",
  SPONSOR_SECRET_KEY: Keypair.random().secret(),
});
export const person = Keypair.random();
export const invite = Keypair.random();
export const DOC_ID = "11".repeat(32);
export const SLOT = 1;

export const bytes = (b: Uint8Array | string) =>
  xdr.ScVal.scvBytes(typeof b === "string" ? Buffer.from(b, "hex") : Buffer.from(b));

/** Stands in for the contract's `invite_message`: like the real one, it names the document, slot and wallet. */
export const inviteMessage = (docId: string, slot: number, wallet: string) => Buffer.from(`invite|${docId}|${slot}|${wallet}`);

export function callArgs(fn: string, o: { wallet?: string; docId?: string; slot?: number; proof?: Uint8Array } = {}) {
  const { wallet = person.publicKey(), docId = DOC_ID, slot = SLOT } = o;
  const proof = o.proof ?? invite.sign(inviteMessage(docId, slot, wallet));
  const base = [new Address(wallet).toScVal(), bytes(docId), xdr.ScVal.scvU32(slot), bytes(proof)];
  if (fn === "sign") return [...base, bytes("22".repeat(32)), xdr.ScVal.scvVoid()];
  if (fn === "cancel") return base.slice(0, 2);
  return base;
}

export type CallOptions = {
  args?: xdr.ScVal[];
  contract?: string;
  source?: Keypair;
  signers?: Keypair[];
  network?: string;
  fee?: string;
  resourceFee?: string;
  /** Unix seconds; 0 means no expiry. */
  maxTime?: number;
  auth?: xdr.SorobanAuthorizationEntry[];
  extra?: xdr.Operation[];
  readWrite?: xdr.LedgerKey[];
};

export const hostFunction = (fn: string, args: xdr.ScVal[], contract = ROLE_CONTRACT_ID) =>
  xdr.HostFunction.hostFunctionTypeInvokeContract(
    new xdr.InvokeContractArgs({ contractAddress: new Address(contract).toScAddress(), functionName: fn, args }),
  );

export const invocation = (func: xdr.HostFunction, subInvocations: xdr.SorobanAuthorizedInvocation[] = []) => {
  if (func.type !== "hostFunctionTypeInvokeContract") throw new Error("Not a contract call");
  return new xdr.SorobanAuthorizedInvocation({
    function: xdr.SorobanAuthorizedFunction.sorobanAuthorizedFunctionTypeContractFn(func.invokeContract),
    subInvocations,
  });
};

export const sourceAuth = (rootInvocation: xdr.SorobanAuthorizedInvocation) =>
  new xdr.SorobanAuthorizationEntry({
    credentials: xdr.SorobanCredentials.sorobanCredentialsSourceAccount(),
    rootInvocation,
  });

export const contractKey = (contract = ROLE_CONTRACT_ID) => new Contract(contract).getFootprint();

/** A contract call signed by the person, the way their wallet returns it. */
export function signedCall(fn: string, o: CallOptions = {}) {
  const source = o.source ?? person;
  const func = hostFunction(fn, o.args ?? callArgs(fn), o.contract);
  const data = new SorobanDataBuilder().setResourceFee(o.resourceFee ?? "50000").setReadWrite(o.readWrite ?? [contractKey()]);
  const tx = new TransactionBuilder(new Account(source.publicKey(), "1"), {
    fee: o.fee ?? "100",
    networkPassphrase: o.network ?? Networks.TESTNET,
    timebounds: { minTime: 0, maxTime: o.maxTime ?? Math.floor(Date.now() / 1000) + 300 },
  }).addOperation(Operation.invokeHostFunction({ func, auth: o.auth ?? [sourceAuth(invocation(func))] }));
  for (const op of o.extra ?? []) tx.addOperation(op);
  const built = tx.setSorobanData(data.build()).build();
  for (const key of o.signers ?? [source]) built.sign(key);
  return built;
}

/** A made-up contract with one document. `person` is invited to `SLOT`. */
export const chain: SponsorChain = {
  document: async (docId) =>
    docId === DOC_ID ? { inviteKeys: [Keypair.random().rawPublicKey(), invite.rawPublicKey()], pending: true } : null,
  inviteMessage: async (docId, slot, wallet) => inviteMessage(docId, slot, wallet),
  account: async (address) => (address === person.publicKey() ? null : { sequence: "7", spendable: 5_000_000_000n }),
  simulate: async () => simulation(),
  submit: async (tx) => ({ status: "confirmed", hash: txHash(tx), fee: 300n }),
  find: async () => null,
};

/** A simulation that succeeds and needs only the contract itself, unless told otherwise. */
export function simulation(
  o: { readOnly?: xdr.LedgerKey[]; readWrite?: xdr.LedgerKey[] } = {},
): rpc.Api.SimulateTransactionSuccessResponse {
  const transactionData = new SorobanDataBuilder().setReadOnly(o.readOnly ?? [contractKey()]).setReadWrite(o.readWrite ?? []);
  return { _parsed: true, id: "1", latestLedger: 1, events: [], minResourceFee: "50000", transactionData };
}
