import { describe, expect, it } from "vitest";
import { Keypair, Networks } from "@stellar/stellar-sdk";
import { ROLE_CONTRACT_ID, sponsorSettings } from "./settings";

const BASELINE_CONTRACT_ID = "CDS3E7DNMFRC6XOJXK3F5ID32Y36RGR3PAXKZOR3NC3AYSERIO2XQ4ZV";
const secret = Keypair.random().secret();
const env = { NEXT_PUBLIC_STELLAR_NETWORK: "testnet", SPONSOR_SECRET_KEY: secret };

describe("sponsor settings", () => {
  it("uses the role contract and the default limits on testnet", () => {
    expect(sponsorSettings(env)).toMatchObject({
      network: "testnet",
      networkPassphrase: Networks.TESTNET,
      contractId: ROLE_CONTRACT_ID,
      maxFee: 2_000_000n,
      documentLimit: 40,
      dailyLimit: 500,
      minBalance: 1_000_000_000n,
    });
  });
  it("refuses mainnet and any unknown network", () => {
    for (const network of ["mainnet", "public", "futurenet", "Testnet"]) {
      expect(() => sponsorSettings({ ...env, NEXT_PUBLIC_STELLAR_NETWORK: network })).toThrow(/only works on testnet/);
    }
  });
  it("refuses any contract except the role contract on testnet", () => {
    expect(() => sponsorSettings({ ...env, SPONSOR_CONTRACT_ID: BASELINE_CONTRACT_ID })).toThrow(/role contract/);
  });
  it("lets the local test network set its own contract", () => {
    const local = { ...env, NEXT_PUBLIC_STELLAR_NETWORK: "local" };
    expect(sponsorSettings({ ...local, SPONSOR_CONTRACT_ID: BASELINE_CONTRACT_ID }).contractId).toBe(BASELINE_CONTRACT_ID);
    expect(() => sponsorSettings(local)).toThrow(/SPONSOR_CONTRACT_ID/);
  });
  it("reads changed limits and refuses broken ones", () => {
    expect(sponsorSettings({ ...env, SPONSOR_MAX_FEE_XLM: "0.05", SPONSOR_DAILY_LIMIT: "10" })).toMatchObject({
      maxFee: 500_000n,
      dailyLimit: 10,
    });
    expect(() => sponsorSettings({ ...env, SPONSOR_MAX_FEE_XLM: "lots" })).toThrow(/SPONSOR_MAX_FEE_XLM/);
    expect(() => sponsorSettings({ ...env, SPONSOR_DOCUMENT_LIMIT: "-1" })).toThrow(/SPONSOR_DOCUMENT_LIMIT/);
  });
  it("says how to create the sponsor when the key is missing", () => {
    expect(() => sponsorSettings({ NEXT_PUBLIC_STELLAR_NETWORK: "testnet" })).toThrow(/npm run sponsor:setup/);
  });
});
