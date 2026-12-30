import { chainConfigFromEnv } from "./contract";

/** Link to a transaction or contract on Stellar Expert, for the network the app runs on. */
export function explorerUrl(path: string): string {
  const testnet = chainConfigFromEnv().networkPassphrase.includes("Test");
  return `https://stellar.expert/explorer/${testnet ? "testnet" : "public"}/${path}`;
}
