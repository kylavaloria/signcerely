import { inspect } from "node:util";
import { Keypair, StrKey } from "@stellar/stellar-sdk";

/** Signs for the sponsor. The secret key can't be read back, printed or turned into JSON. */
export class SponsorKey {
  readonly publicKey: string;
  #keypair: Keypair;

  constructor(secret: string) {
    // Never pass the SDK's own error on: it could repeat the value.
    if (!StrKey.isValidEd25519SecretSeed(secret)) throw new Error("SPONSOR_SECRET_KEY isn't a valid Stellar secret key.");
    this.#keypair = Keypair.fromSecret(secret);
    this.publicKey = this.#keypair.publicKey();
  }

  sign(tx: { sign(...keys: Keypair[]): void }): void {
    tx.sign(this.#keypair);
  }

  toJSON() {
    return { publicKey: this.publicKey };
  }
  toString() {
    return `SponsorKey(${this.publicKey})`;
  }
  [inspect.custom]() {
    return this.toString();
  }
}
