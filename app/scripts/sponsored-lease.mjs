// A scripted sample lease on the role contract, where four people join with 0 XLM.
// The sponsor creates their accounts and pays for every approval and signature.
//
// Usage, from app/: npm run sponsor:setup   (once, creates the sponsor)
//                   npm run sponsored-lease
//
// Every run makes new wallets and a new made-up document. Their secret keys are never
// printed or saved. It doesn't touch the web app or its database.
import { createHash, randomBytes } from "node:crypto";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import {
  Address,
  Contract,
  Keypair,
  Operation,
  TransactionBuilder,
  rpc,
  scValToNative,
  xdr,
} from "@stellar/stellar-sdk";

const ENV_FILE = fileURLToPath(new URL("../.env.local", import.meta.url));
const FRIENDBOT = { testnet: "https://friendbot.stellar.org", local: "http://localhost:8000/friendbot" };
// Numbers from the contract's Role and Status enums.
const ROLE = { signer: 0, witness: 1, approver: 2 };
const COMPLETED = 1;

const sha256 = (data) => createHash("sha256").update(data).digest();
const hex = (b) => Buffer.from(b).toString("hex");
const bytes = (b) => xdr.ScVal.scvBytes(b);
const u32 = (n) => xdr.ScVal.scvU32(n);
const none = xdr.ScVal.scvVoid();
const address = (keypair) => new Address(keypair.publicKey()).toScVal();

async function main() {
  const [major, minor] = process.versions.node.split(".").map(Number);
  if (major < 22 || (major === 22 && minor < 18)) throw new Error(`This needs Node 22.18 or newer. You have ${process.versions.node}.`);
  const { stroopsToXlm } = await import("../src/lib/sponsor/amounts.ts");
  const { memoryLedger } = await import("../src/lib/sponsor/ledger.ts");
  const { sponsorService } = await import("../src/lib/sponsor/service.ts");
  const { sponsorSettings } = await import("../src/lib/sponsor/settings.ts");
  const { inviteMessage } = await import("../src/lib/stellar/contract.ts");

  if (existsSync(ENV_FILE)) process.loadEnvFile(ENV_FILE);
  const settings = sponsorSettings();
  const sponsor = sponsorService(settings, memoryLedger());
  const server = new rpc.Server(settings.rpcUrl, { allowHttp: settings.network === "local" });
  const contract = new Contract(settings.contractId);
  if ((await server.getNetwork()).passphrase !== settings.networkPassphrase) throw new Error("The RPC server is on another network.");

  const paid = [];
  // Testnet has several RPC servers and some lag behind. Wait until they all seem to know the last transaction.
  const settle = async (hash) => {
    let ledger = 0;
    for (let ahead = 0, tries = 0; ahead < 3; tries++) {
      if (tries === 60) throw new Error("The RPC server is behind. Try again in a minute.");
      if (!ledger) ledger = (await server.getTransaction(hash)).ledger ?? 0;
      ahead = ledger && (await server.getLatestLedger()).sequence > ledger ? ahead + 1 : 0;
      if (ahead < 3) await new Promise((resolve) => setTimeout(resolve, 500));
    }
  };
  const report = async (label, hash, fee) => {
    paid.push(hash);
    console.log(`  OK       ${label}  (fee ${stroopsToXlm(fee)} XLM)`);
    console.log(settings.network === "testnet" ? `           https://stellar.expert/explorer/testnet/tx/${hash}` : `           ${hash}`);
    await settle(hash);
  };

  console.log(`SCRIPTED SAMPLE on Stellar ${settings.network}: made-up lease, made-up people`);
  console.log(`Contract ${settings.contractId}`);
  console.log(`Sponsor  ${settings.key.publicKey}\n`);

  const sender = Keypair.random();
  const funded = await fetch(`${FRIENDBOT[settings.network]}/?addr=${sender.publicKey()}`).catch(() => null);
  if (!funded?.ok) throw new Error("Friendbot couldn't fund the sender. Try again in a minute.");
  const people = [
    { name: "Approver", role: ROLE.approver, target: none },
    { name: "Signer", role: ROLE.signer, target: none },
    { name: "Witness 1", role: ROLE.witness, target: u32(1) },
    { name: "Witness 2", role: ROLE.witness, target: u32(1) },
  ].map((p, slot) => ({ ...p, slot, wallet: Keypair.random(), invite: Keypair.random() }));
  const [approver, signer, witness1, witness2] = people;
  const docId = randomBytes(32);
  const originalHash = sha256(`sample lease ${hex(docId)}`);
  const finalHash = sha256(`sample lease, signed ${hex(docId)}`);

  // ---------- helpers ----------
  const build = async (wallet, operation, fee = "100") =>
    new TransactionBuilder(await server.getAccount(wallet.publicKey()), { fee, networkPassphrase: settings.networkPassphrase })
      .addOperation(operation)
      .setTimeout(300);
  /** A call the contract accepts, signed by the person's wallet. */
  const signed = async (wallet, fn, args, fee) => {
    const tx = await server.prepareTransaction((await build(wallet, contract.call(fn, ...args), fee)).build());
    tx.sign(wallet);
    return tx;
  };
  /** A call the contract would refuse can't be prepared, so borrow the resources of one it accepts. */
  const forced = async (wallet, fn, args, like) => {
    const func = contract.call(fn, ...args).body.value.hostFunction;
    const rootInvocation = new xdr.SorobanAuthorizedInvocation({
      function: xdr.SorobanAuthorizedFunction.sorobanAuthorizedFunctionTypeContractFn(func.invokeContract),
      subInvocations: [],
    });
    const auth = [
      new xdr.SorobanAuthorizationEntry({ credentials: xdr.SorobanCredentials.sorobanCredentialsSourceAccount(), rootInvocation }),
    ];
    const tx = (await build(wallet, Operation.invokeHostFunction({ func, auth })))
      .setSorobanData(like.toEnvelope().value.tx.ext.sorobanData)
      .build();
    tx.sign(wallet);
    return tx;
  };
  const claim = async (p, wallet = p.wallet) => ({
    docId: hex(docId),
    slot: p.slot,
    wallet: wallet.publicKey(),
    inviteProof: p.invite.sign(await inviteMessage(settings, hex(docId), p.slot, wallet.publicKey())),
  });
  const slotArgs = async (p) => [address(p.wallet), bytes(docId), u32(p.slot), bytes((await claim(p)).inviteProof)];
  const signArgs = async (p, final = none) => [...(await slotArgs(p)), bytes(sha256(`sample signature ${p.name} ${hex(docId)}`)), final];

  const pay = async (label, tx) => {
    const result = await sponsor.sponsorCall(tx.toXDR());
    if (result.status !== "sponsored") throw new Error(`${label}: ${result.status}. ${result.message ?? ""}`);
    await report(label, result.payment.hash, result.payment.fee);
  };
  let refusedCount = 0;
  const expectRefused = (label, result, reason) => {
    if (result.status !== "rejected" || result.reason !== reason) {
      throw new Error(`${label}: expected a refusal (${reason}), got ${result.status} ${result.reason ?? ""}`);
    }
    refusedCount++;
    console.log(`  REFUSED  ${label}: ${result.message}`);
  };

  // ---------- 1. the sender pays for this one ----------
  console.log("1. The sender creates the lease and pays the fee");
  const create = await signed(sender, "create", [
    address(sender),
    bytes(docId),
    bytes(originalHash),
    xdr.ScVal.scvVec(people.map((p) => bytes(p.invite.rawPublicKey()))),
    xdr.ScVal.scvVec(people.map((p) => u32(p.role))),
    xdr.ScVal.scvVec(people.map((p) => p.target)),
    xdr.ScVal.scvBool(true),
  ]);
  const sent = await server.sendTransaction(create);
  const created = await server.pollTransaction(sent.hash, { attempts: 40, sleepStrategy: () => 1000 });
  if (created.status !== rpc.Api.GetTransactionStatus.SUCCESS) throw new Error(`The lease wasn't created: ${sent.hash}`);
  await report("Sender creates the lease", sent.hash, created.resultXdr.feeCharged);

  // ---------- 2. accounts ----------
  console.log("\n2. Four people join with new wallets. The sponsor creates their accounts with 0 XLM");
  const stranger = Keypair.random();
  const copied = { ...(await claim(signer)), wallet: stranger.publicKey() };
  expectRefused("Stranger copies the Signer's invite", await sponsor.prepareAccount(copied), "not-invited");
  for (const p of people) {
    const mine = await claim(p);
    const ready = await sponsor.prepareAccount(mine);
    if (ready.status !== "ready") throw new Error(`${p.name}: ${ready.status}. ${ready.message ?? ""}`);
    const tx = TransactionBuilder.fromXDR(ready.xdr, settings.networkPassphrase);
    tx.sign(p.wallet);
    const result = await sponsor.createAccount(tx.toXDR(), mine);
    if (result.status !== "sponsored" || !result.payment) throw new Error(`${p.name}: ${result.status}. ${result.message ?? ""}`);
    await report(`Account for ${p.name}`, result.payment.hash, result.payment.fee);
  }

  // ---------- 3. approvals and signatures ----------
  console.log("\n3. They approve and sign. The sponsor pays every fee");
  const approve = await signed(approver.wallet, "approve", await slotArgs(approver));
  const early = await forced(signer.wallet, "sign", await signArgs(signer), approve);
  expectRefused("Signer signs before the approval", await sponsor.sponsorCall(early.toXDR()), "would-fail");
  const cancel = await forced(signer.wallet, "cancel", [address(signer.wallet), bytes(docId)], approve);
  expectRefused("Signer asks the sponsor to pay for a cancel", await sponsor.sponsorCall(cancel.toXDR()), "not-allowed");
  const pricey = await signed(approver.wallet, "approve", await slotArgs(approver), "5000000");
  expectRefused("Approver offers a fee of over 0.5 XLM", await sponsor.sponsorCall(pricey.toXDR()), "fee-too-high");
  const unsigned = TransactionBuilder.fromXDR(approve.toXDR(), settings.networkPassphrase);
  unsigned.signatures.length = 0;
  unsigned.sign(stranger);
  expectRefused("Someone else signs the Approver's transaction", await sponsor.sponsorCall(unsigned.toXDR()), "bad-signature");

  await pay("Approver approves", approve);
  await pay("Signer signs", await signed(signer.wallet, "sign", await signArgs(signer)));
  await pay("Witness 1 signs", await signed(witness1.wallet, "sign", await signArgs(witness1)));
  await pay("Witness 2 signs last", await signed(witness2.wallet, "sign", await signArgs(witness2, bytes(finalHash))));

  // ---------- 4. read everything back ----------
  const read = await server.simulateTransaction((await build(sender, contract.call("get_document", bytes(docId)))).build());
  if (rpc.Api.isSimulationError(read)) throw new Error(`The lease couldn't be read back: ${read.error}`);
  const doc = scValToNative(read.result.retval);
  if (Number(doc.status) !== COMPLETED || hex(doc.final_hash) !== hex(finalHash)) throw new Error("The lease isn't Completed.");
  const balances = await Promise.all(people.map(async (p) => (await server.getAccountEntry(p.wallet.publicKey())).balance));
  if (balances.some((b) => b !== 0n)) throw new Error("A wallet no longer holds 0 XLM.");
  // The last four are fee bumps: the sponsor outside, the person inside.
  const bumps = await Promise.all(paid.slice(-4).map(async (hash) => (await server.getTransaction(hash)).envelopeXdr));
  bumps.forEach((envelope, i) => {
    const tx = TransactionBuilder.fromXDR(envelope, settings.networkPassphrase);
    if (tx.feeSource !== settings.key.publicKey || tx.innerTransaction.source !== people[i].wallet.publicKey()) {
      throw new Error(`${people[i].name}'s transaction has the wrong fee source.`);
    }
  });
  if (paid.length !== 9) throw new Error(`Expected 9 transactions, got ${paid.length}.`);

  console.log("\n4. Read back from Stellar");
  console.log(`  Document      ${hex(docId)}`);
  console.log("  Status        Completed");
  people.forEach((p, i) => console.log(`  ${p.name.padEnd(13)} ${p.wallet.publicKey()}  ${stroopsToXlm(balances[i])} XLM`));
  console.log("  Fee source    the sponsor, on all 4 approvals and signatures");
  console.log(`\nSCRIPTED SAMPLE done: ${paid.length} successful transactions, ${refusedCount} bad ones refused.`);
}

main().catch((e) => {
  console.error(`\nStopped: ${e.message}`);
  process.exitCode = 1;
});
