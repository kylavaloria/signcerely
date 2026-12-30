export type RejectReason =
  | "unreadable" // not a transaction we can read
  | "not-allowed" // not one approve, sign or decline call on the role contract
  | "wrong-wallet" // the wallet in the call isn't the one sending the transaction
  | "bad-signature" // unsigned, changed after signing, or signed for another network
  | "extra-permission" // asks the wallet to authorize something else
  | "expired" // no expiry, already expired, or valid for too long
  | "fee-too-high"
  | "not-invited" // the invite proof doesn't match this spot
  | "changed" // not the account creation that was prepared
  | "would-fail"; // the contract or the network would refuse it

/** The sponsor won't pay for this transaction. The message is safe to show to a person. */
export class SponsorRejected extends Error {
  readonly reason: RejectReason;

  constructor(reason: RejectReason, message: string) {
    super(message);
    this.name = "SponsorRejected";
    this.reason = reason;
  }
}
