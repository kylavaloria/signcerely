// Creates the sponsor: the testnet account that pays network fees for invited people.
//
// Usage, from app/: npm run sponsor:setup
//
// It makes a new account, saves its secret key to app/.env.local and funds it with free
// test XLM. Only the public address is printed. Running it again keeps the same account.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { Keypair, rpc } from "@stellar/stellar-sdk";

const ENV_FILE = fileURLToPath(new URL("../.env.local", import.meta.url));
const NAME = "SPONSOR_SECRET_KEY";
const FRIENDBOT = { testnet: "https://friendbot.stellar.org", local: "http://localhost:8000/friendbot" };

async function isFunded(server, address) {
  try {
    await server.getAccount(address);
    return true;
  } catch (e) {
    if (/not found/i.test(e.message)) return false;
    throw new Error("Couldn't reach the Stellar network. Check your connection and run this again.");
  }
}

async function main() {
  const [major, minor] = process.versions.node.split(".").map(Number);
  if (major < 22 || (major === 22 && minor < 18)) {
    throw new Error(`This needs Node 22.18 or newer. You have ${process.versions.node}.`);
  }
  const { readEnvValue, setEnvValue } = await import("../src/lib/sponsor/env-file.ts");
  const { SponsorKey } = await import("../src/lib/sponsor/key.ts");
  const { sponsorNetwork } = await import("../src/lib/sponsor/settings.ts");

  if (existsSync(ENV_FILE)) process.loadEnvFile(ENV_FILE);
  const { network, networkPassphrase, rpcUrl } = sponsorNetwork();
  const server = new rpc.Server(rpcUrl, { allowHttp: network === "local" });
  const { passphrase } = await server.getNetwork().catch(() => {
    throw new Error("Couldn't reach the Stellar network. Check your connection and run this again.");
  });
  if (passphrase !== networkPassphrase) throw new Error(`The RPC server isn't on ${network}.`);

  const text = existsSync(ENV_FILE) ? readFileSync(ENV_FILE, "utf8") : "";
  const saved = readEnvValue(text, NAME);
  const secret = saved ?? Keypair.random().secret();
  const { publicKey } = new SponsorKey(secret);
  // Save the key first, so a funded account is never lost.
  if (!saved) writeFileSync(ENV_FILE, setEnvValue(text, NAME, secret), { mode: 0o600 });

  if (await isFunded(server, publicKey)) {
    console.log("The sponsor account is already set up.");
  } else {
    const res = await fetch(`${FRIENDBOT[network]}/?addr=${publicKey}`).catch(() => null);
    if (!res?.ok) throw new Error("Friendbot couldn't fund the account. Run this again in a minute.");
    console.log("The sponsor account is ready. Its secret key is saved in app/.env.local.");
  }
  console.log(`Address  ${publicKey}`);
  if (network === "testnet") console.log(`Explorer https://stellar.expert/explorer/testnet/account/${publicKey}`);
}

main().catch((e) => {
  console.error(`Stopped: ${e.message}`);
  process.exitCode = 1;
});
