// Runs one sample lease on the role-enforced contract (contracts/signing-roles) on Stellar testnet:
// one Approver, one Signer and two Witnesses bound to that Signer.
//
// Usage, from app/: npm run sample-lease
//
// Every run makes new wallets, a new document id and new made-up fingerprints, so it can be
// run again at any time. The wallets only hold free test XLM and their secret keys are
// never printed or saved. It doesn't touch the web app, its contract or its database.
import { createHash, randomBytes } from "node:crypto";
import {
  Address,
  BASE_FEE,
  Contract,
  Keypair,
  Networks,
  TransactionBuilder,
  rpc,
  scValToNative,
  xdr,
} from "@stellar/stellar-sdk";

const RPC_URL = "https://soroban-testnet.stellar.org";
const FRIENDBOT_URL = "https://friendbot.stellar.org";
const CONTRACT_ID = "CCRDGE2USN3SDICA2BZJ7CLJES4XYIBIBTKPP5FI4M35F2WBMOX6AF5J";
const EXPLORER = "https://stellar.expert/explorer/testnet";

// Numbers from the contract's Role, Status and Error enums.
const ROLE = { signer: 0, witness: 1, approver: 2 };
const COMPLETED = 1;
const ERRORS = { 14: "ApprovalPending", 15: "WitnessTooEarly" };

const server = new rpc.Server(RPC_URL);
const contract = new Contract(CONTRACT_ID);
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const sha256 = (data) => createHash("sha256").update(data).digest();
const hex = (bytes) => Buffer.from(bytes).toString("hex");

const bytes = (b) => xdr.ScVal.scvBytes(b);
const u32 = (n) => xdr.ScVal.scvU32(n);
const vec = (items) => xdr.ScVal.scvVec(items);
const none = xdr.ScVal.scvVoid();
const address = (keypair) => new Address(keypair.publicKey()).toScVal();

// The ledger of our last transaction. RPC servers can lag behind it for a moment.
let lastLedger = 0;

async function fund(keypair) {
  for (let attempt = 1; ; attempt++) {
    const res = await fetch(`${FRIENDBOT_URL}/?addr=${keypair.publicKey()}`).catch(() => null);
    if (res?.ok) return;
    if (attempt === 3) throw new Error("Friendbot couldn't fund a wallet. Try again in a minute.");
    await sleep(2000);
  }
}

async function loadAccount(publicKey) {
  for (let attempt = 1; ; attempt++) {
    try {
      return await server.getAccount(publicKey);
    } catch (e) {
      if (attempt === 5) throw e;
      await sleep(1000);
    }
  }
}

async function simulate(source, fn, args) {
  const tx = new TransactionBuilder(await loadAccount(source.publicKey()), {
    fee: BASE_FEE,
    networkPassphrase: Networks.TESTNET,
  })
    .addOperation(contract.call(fn, ...args))
    .setTimeout(120)
    .build();
  for (let attempt = 1; ; attempt++) {
    const sim = await server.simulateTransaction(tx);
    if (sim.latestLedger >= lastLedger) return { tx, sim };
    if (attempt === 10) throw new Error("The testnet RPC server is behind. Try again in a minute.");
    await sleep(1000);
  }
}

/** Simulate, sign and submit a call, then wait until it is confirmed. */
async function submit(label, keypair, fn, args) {
  const { tx, sim } = await simulate(keypair, fn, args);
  if (rpc.Api.isSimulationError(sim)) throw new Error(`${label} was rejected: ${sim.error}`);
  const ready = rpc.assembleTransaction(tx, sim).build();
  ready.sign(keypair);
  const sent = await server.sendTransaction(ready);
  if (sent.status !== "PENDING") throw new Error(`${label} was not accepted: ${sent.status}`);
  const result = await server.pollTransaction(sent.hash, { attempts: 40, sleepStrategy: () => 1000 });
  if (result.status !== rpc.Api.GetTransactionStatus.SUCCESS) {
    throw new Error(`${label} did not succeed (${result.status}): ${sent.hash}`);
  }
  lastLedger = result.ledger;
  console.log(`  OK        ${label}`);
  console.log(`            ${EXPLORER}/tx/${sent.hash}`);
}

/** Try a call that breaks a rule. The simulation refuses it, so no transaction is sent. */
async function expectRejected(label, keypair, fn, args, code) {
  const { sim } = await simulate(keypair, fn, args);
  const actual = rpc.Api.isSimulationError(sim) ? sim.error.match(/Error\(Contract, #(\d+)\)/)?.[1] : "none";
  if (Number(actual) !== code) throw new Error(`${label}: expected ${ERRORS[code]} (#${code}), got #${actual}`);
  console.log(`  REJECTED  ${label}: ${ERRORS[code]} (#${code})`);
}

async function read(source, fn, args) {
  const { sim } = await simulate(source, fn, args);
  if (rpc.Api.isSimulationError(sim)) throw new Error(`${fn} failed: ${sim.error}`);
  return sim.result.retval;
}

async function main() {
  const started = Date.now();
  const { passphrase } = await server.getNetwork();
  if (passphrase !== Networks.TESTNET) throw new Error("This script only runs on Stellar testnet.");

  console.log("Sample lease on Stellar testnet (scripted, made-up document)");
  console.log(`Contract ${CONTRACT_ID}\n`);

  const sender = Keypair.random();
  const people = [
    { name: "Approver", role: ROLE.approver, target: none },
    { name: "Signer", role: ROLE.signer, target: none },
    { name: "Witness 1", role: ROLE.witness, target: u32(1) },
    { name: "Witness 2", role: ROLE.witness, target: u32(1) },
  ].map((p, slot) => ({ ...p, slot, wallet: Keypair.random(), invite: Keypair.random() }));
  const [approver, signer, witness1, witness2] = people;

  console.log("Funding 5 new test wallets...\n");
  await Promise.all([sender, ...people.map((p) => p.wallet)].map(fund));

  const docId = randomBytes(32);
  const originalHash = sha256(`sample lease ${hex(docId)}`);
  const finalHash = sha256(`sample lease, signed ${hex(docId)}`);

  await submit("Sender creates the lease", sender, "create", [
    address(sender),
    bytes(docId),
    bytes(originalHash),
    vec(people.map((p) => bytes(p.invite.rawPublicKey()))),
    vec(people.map((p) => u32(p.role))),
    vec(people.map((p) => p.target)),
    xdr.ScVal.scvBool(true),
  ]);

  // The invite proof: this slot's invite key signs a message that names the wallet.
  const slotArgs = async (p) => {
    const message = await read(sender, "invite_message", [bytes(docId), u32(p.slot), address(p.wallet)]);
    return [address(p.wallet), bytes(docId), u32(p.slot), bytes(p.invite.sign(Buffer.from(scValToNative(message))))];
  };
  const signArgs = async (p, final = none) => [
    ...(await slotArgs(p)),
    bytes(sha256(`sample signature ${p.name} ${hex(docId)}`)),
    final,
  ];

  await expectRejected("Signer tries before the approval", signer.wallet, "sign", await signArgs(signer), 14);
  await submit("Approver approves", approver.wallet, "approve", await slotArgs(approver));
  await expectRejected("Witness 1 tries before the Signer", witness1.wallet, "sign", await signArgs(witness1), 15);
  await submit("Signer signs", signer.wallet, "sign", await signArgs(signer));
  await submit("Witness 1 signs", witness1.wallet, "sign", await signArgs(witness1));
  await submit("Witness 2 signs last", witness2.wallet, "sign", await signArgs(witness2, bytes(finalHash)));

  const [doc, signatures, approvals] = await Promise.all(
    ["get_document", "get_signatures", "get_approvals"].map(async (fn) =>
      scValToNative(await read(sender, fn, [bytes(docId)])),
    ),
  );
  const matches =
    Number(doc.status) === COMPLETED &&
    hex(doc.original_hash) === hex(originalHash) &&
    hex(doc.final_hash) === hex(finalHash) &&
    approvals[approver.slot]?.approver === approver.wallet.publicKey() &&
    [signer, witness1, witness2].every((p) => signatures[p.slot]?.signer === p.wallet.publicKey());
  if (!matches) throw new Error("The record on Stellar doesn't match what was signed.");

  console.log("\nRead back from the contract");
  console.log(`  Document   ${hex(docId)}`);
  console.log(`  Status     Completed`);
  console.log(`  Approvals  ${doc.approved_count} of 1`);
  console.log(`  Signatures ${doc.signed_count} of 3 (1 Signer, 2 Witnesses)`);
  console.log(`\nDone in ${Math.round((Date.now() - started) / 1000)} seconds.`);
}

main().catch((e) => {
  console.error(`\nStopped: ${e.message}`);
  process.exitCode = 1;
});
