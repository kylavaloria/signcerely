import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { Keypair, TransactionBuilder } from "@stellar/stellar-sdk";
import type { SponsorChain } from "./chain";
import { memoryLedger } from "./ledger";
import { sponsorService } from "./service";
import type { SponsorSettings } from "./settings";
import { DOC_ID, SLOT, chain, invite, inviteMessage, person, settings, signedCall } from "./test-helpers";
import { txHash, type SubmitResult } from "./submit";

const wallet = person.publicKey();
const claim = { docId: DOC_ID, slot: SLOT, wallet, inviteProof: invite.sign(inviteMessage(DOC_ID, SLOT, wallet)) };
/** The person has an account, holding this much. */
const personHas = (stroops: bigint): Partial<SponsorChain> => ({
  account: async (a) => ({ sequence: "7", spendable: a === wallet ? stroops : 5_000_000_000n }),
});
const service = (o: Partial<SponsorChain> = {}, s: Partial<SponsorSettings> = {}, ledger = memoryLedger()) =>
  sponsorService({ ...settings, ...s }, ledger, { ...chain, ...o });
const answers = (result: object): Partial<SponsorChain> => ({
  submit: async (tx) => ({ hash: txHash(tx), ...result }) as SubmitResult,
});

async function signedCreation(from = service()) {
  const ready = await from.prepareAccount(claim);
  if (ready.status !== "ready") throw new Error(ready.status);
  const tx = TransactionBuilder.fromXDR(ready.xdr, settings.networkPassphrase);
  tx.sign(person);
  return tx.toXDR();
}

describe("sponsor service: creating an account", () => {
  it("prepares, checks and sends it, and returns the hash and fee", async () => {
    const xdr = await signedCreation();
    const result = await service().createAccount(xdr, claim);
    expect(result).toEqual({ status: "sponsored", payment: { hash: expect.stringMatching(/^[0-9a-f]{64}$/), fee: 300n } });
  });
  it("skips a wallet that already has an account", async () => {
    const xdr = await signedCreation();
    const there = service(personHas(0n));
    expect(await there.prepareAccount(claim)).toEqual({ status: "not-needed" });
    expect(await there.createAccount(xdr, claim)).toEqual({ status: "sponsored", payment: null });
  });
  it("rejects a wallet that wasn't invited, with the reason", async () => {
    const stranger = { ...claim, wallet: Keypair.random().publicKey() };
    expect(await service().prepareAccount(stranger)).toMatchObject({ status: "rejected", reason: "not-invited" });
  });
  it("says to try later when two creations collide, and gives the place back", async () => {
    const xdr = await signedCreation();
    const ledger = memoryLedger();
    const limit = { documentLimit: 1 };
    const collided = service(answers({ status: "not-sent", code: "txBadSeq" }), limit, ledger);
    expect(await collided.createAccount(xdr, claim)).toMatchObject({ status: "try-later" });
    expect(await service({}, limit, ledger).createAccount(xdr, claim)).toMatchObject({ status: "sponsored" });
  });
  it("says to try later at a limit, because only the sponsor can pay", async () => {
    const xdr = await signedCreation();
    expect(await service({}, { dailyLimit: 0 }).createAccount(xdr, claim)).toMatchObject({ status: "try-later" });
  });
});

describe("sponsor service: paying for a signed call", () => {
  const xdr = signedCall("sign").toXDR();

  it("sends it and returns the hash and fee", async () => {
    expect(await service().sponsorCall(xdr)).toEqual({
      status: "sponsored",
      payment: { hash: expect.stringMatching(/^[0-9a-f]{64}$/), fee: 300n },
    });
  });
  it("rejects a call that isn't allowed, with the reason, and sends nothing", async () => {
    const quiet = service({ submit: async () => Promise.reject(new Error("Something was sent.")) });
    expect(await quiet.sponsorCall(signedCall("cancel").toXDR())).toMatchObject({ status: "rejected", reason: "not-allowed" });
  });
  it("lets a wallet with enough XLM pay its own fee at a limit", async () => {
    const result = await service(personHas(10_000_000n), { documentLimit: 0 }).sponsorCall(xdr);
    expect(result).toMatchObject({ status: "pay-own-fee", signedXdr: xdr });
  });
  it("asks a wallet with 0 XLM to try later at a limit or a low sponsor balance", async () => {
    expect(await service(personHas(0n), { documentLimit: 0 }).sponsorCall(xdr)).toMatchObject({ status: "try-later" });
    expect(await service(personHas(0n), { minBalance: 6_000_000_000n }).sponsorCall(xdr)).toMatchObject({ status: "try-later" });
  });
  it("counts and pays once when the same call is sent again", async () => {
    const sent = new Map<string, SubmitResult>();
    const ledger = memoryLedger();
    const network: Partial<SponsorChain> = {
      submit: async (tx) => {
        const hash = txHash(tx);
        if (sent.has(hash)) return { status: "not-sent", hash, code: "txBadSeq" };
        sent.set(hash, { status: "confirmed", hash, fee: 300n });
        return sent.get(hash)!;
      },
      find: async (hash) => sent.get(hash) ?? null,
    };
    const once = service(network, { documentLimit: 1 }, ledger);
    const first = await once.sponsorCall(xdr);
    expect(await once.sponsorCall(xdr)).toEqual(first);
    expect(sent.size).toBe(1);
  });
  it("recognizes a call that already went through when the contract refuses it", async () => {
    const already = { _parsed: true, id: "1", latestLedger: 1, events: [], error: "Error(Contract, #6)" } as const;
    const done = service({
      simulate: async () => ({ ...already, events: [] }),
      find: async (hash) => ({ status: "confirmed", hash, fee: 300n }),
    });
    expect(await done.sponsorCall(xdr)).toMatchObject({ status: "sponsored", payment: { fee: 300n } });
    expect(await service({ simulate: async () => ({ ...already, events: [] }) }).sponsorCall(xdr)).toMatchObject({
      status: "rejected",
      reason: "would-fail",
    });
  });
  it("still reports the fee when the call fails on the network", async () => {
    expect(await service(answers({ status: "failed", fee: 200n })).sponsorCall(xdr)).toMatchObject({
      status: "rejected",
      reason: "would-fail",
      payment: { fee: 200n },
    });
  });
  it("keeps the place when there is no answer, because it may still go through", async () => {
    const ledger = memoryLedger();
    const limit = { documentLimit: 1 };
    expect(await service(answers({ status: "unknown" }), limit, ledger).sponsorCall(xdr)).toMatchObject({ status: "try-later" });
    const other = signedCall("approve").toXDR();
    expect(await service(personHas(0n), limit, ledger).sponsorCall(other)).toMatchObject({ status: "try-later" });
    expect(await service({}, limit, ledger).sponsorCall(xdr)).toMatchObject({ status: "sponsored" });
  });
  it("says to try later when Stellar can't be reached", async () => {
    const offline = service({ document: async () => Promise.reject(new Error("offline")) });
    expect(await offline.sponsorCall(xdr)).toMatchObject({ status: "try-later", message: expect.stringMatching(/try again/) });
  });
  it("still counts as paid when the record can't be saved", async () => {
    const broken = { ...memoryLedger(), record: async () => Promise.reject(new Error("database down")) };
    expect(await service({}, {}, broken).sponsorCall(xdr)).toMatchObject({ status: "sponsored" });
  });
});

describe("sponsor service: where it is used", () => {
  const src = fileURLToPath(new URL("../..", import.meta.url));
  const files = readdirSync(src, { recursive: true, encoding: "utf8" }).filter((f) => /\.tsx?$/.test(f));
  const isSponsor = (f: string) => f.replaceAll("\\", "/").startsWith("lib/sponsor/");

  it("has no Next.js code, so scripts can use it too", () => {
    for (const f of files.filter(isSponsor)) {
      expect(readFileSync(`${src}/${f}`, "utf8"), f).not.toMatch(/from "(next[/"]|server-only|@\/)/);
    }
  });
  it("isn't used by any page or route yet", () => {
    for (const f of files.filter((f) => !isSponsor(f))) expect(readFileSync(`${src}/${f}`, "utf8"), f).not.toMatch(/lib\/sponsor/);
  });
});
