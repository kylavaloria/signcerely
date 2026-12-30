import { Networks, StrKey } from "@stellar/stellar-sdk";
import { xlmToStroops } from "./amounts.ts";
import { SponsorKey } from "./key.ts";

/**
 * Settings for the sponsor: the account that pays network fees for invited
 * people who hold no XLM. Server-only. No Next.js imports, so scripts and
 * tests use the same code.
 */

/** The role contract on testnet (contracts/signing-roles). See docs/DEPLOYMENTS.md. */
export const ROLE_CONTRACT_ID = "CCRDGE2USN3SDICA2BZJ7CLJES4XYIBIBTKPP5FI4M35F2WBMOX6AF5J";

const NETWORKS = {
  testnet: { passphrase: Networks.TESTNET, rpcUrl: "https://soroban-testnet.stellar.org" },
  // A private network, used only by the end-to-end tests.
  local: { passphrase: Networks.STANDALONE, rpcUrl: "http://localhost:8000/rpc" },
} as const;

export type SponsorNetwork = keyof typeof NETWORKS;

export type SponsorSettings = {
  network: SponsorNetwork;
  networkPassphrase: string;
  rpcUrl: string;
  /** The only contract the sponsor pays for. */
  contractId: string;
  key: SponsorKey;
  /** The most one transaction may cost, in stroops. */
  maxFee: bigint;
  /** Sponsored transactions allowed per document. */
  documentLimit: number;
  /** Sponsored transactions allowed per day, all documents together. */
  dailyLimit: number;
  /** The sponsor stops paying below this balance, in stroops. */
  minBalance: bigint;
};

type Env = Record<string, string | undefined>;

/** The network the sponsor may use. Anything except testnet or the local test network is refused. */
export function sponsorNetwork(env: Env = process.env) {
  const name = env.NEXT_PUBLIC_STELLAR_NETWORK?.trim() || "testnet";
  if (name !== "testnet" && name !== "local") {
    throw new Error(`The sponsor only works on testnet, not on "${name}".`);
  }
  return {
    network: name as SponsorNetwork,
    networkPassphrase: NETWORKS[name].passphrase as string,
    rpcUrl: env.NEXT_PUBLIC_STELLAR_RPC_URL?.trim() || NETWORKS[name].rpcUrl,
  };
}

function contractId(network: SponsorNetwork, value: string | undefined): string {
  const id = value?.trim();
  if (network === "testnet") {
    if (id && id !== ROLE_CONTRACT_ID) throw new Error("SPONSOR_CONTRACT_ID isn't the role contract on testnet.");
    return ROLE_CONTRACT_ID;
  }
  if (!id || !StrKey.isValidContract(id)) throw new Error("Set SPONSOR_CONTRACT_ID to the contract on the local network.");
  return id;
}

function amount(env: Env, name: string, fallback: string): bigint {
  const stroops = xlmToStroops(env[name]?.trim() || fallback);
  if (stroops === null || stroops === 0n) throw new Error(`${name} must be an amount of XLM above 0, such as ${fallback}.`);
  return stroops;
}

function count(env: Env, name: string, fallback: number): number {
  const text = env[name]?.trim() || String(fallback);
  if (!/^\d{1,6}$/.test(text)) throw new Error(`${name} must be a whole number, such as ${fallback}.`);
  return Number(text);
}

/** Read and check every sponsor setting. Throws when one is missing or not allowed. */
export function sponsorSettings(env: Env = process.env): SponsorSettings {
  if (typeof window !== "undefined") throw new Error("The sponsor settings are for the server only.");
  const chain = sponsorNetwork(env);
  const secret = env.SPONSOR_SECRET_KEY?.trim();
  if (!secret) throw new Error("SPONSOR_SECRET_KEY is missing. Run: npm run sponsor:setup");
  return {
    ...chain,
    contractId: contractId(chain.network, env.SPONSOR_CONTRACT_ID),
    key: new SponsorKey(secret),
    maxFee: amount(env, "SPONSOR_MAX_FEE_XLM", "0.2"),
    documentLimit: count(env, "SPONSOR_DOCUMENT_LIMIT", 40),
    dailyLimit: count(env, "SPONSOR_DAILY_LIMIT", 500),
    minBalance: amount(env, "SPONSOR_MIN_BALANCE_XLM", "100"),
  };
}
