import { describe, expect, it } from "vitest";
import { activityFor, reasonOf, type ActivityEvent } from "./activity";

const event = (kind: string, signer_id: string | null = null, reason?: string): ActivityEvent => ({
  kind,
  signer_id,
  created_at: "2026-01-01T00:00:00Z",
  tx_hash: null,
  detail: reason ? { reason } : {},
});

describe("document activity", () => {
  const events = [
    event("created"),
    event("sent"),
    event("invited", "bob"),
    event("invited", "carol"),
    event("viewed", "bob"),
    event("viewed", "carol"),
    event("reminder_sent", "carol"),
    event("signed", "carol"),
    event("declined", "bob", "The dates are wrong"),
  ];

  it("shows an invited person the main steps and their own", () => {
    expect(activityFor(events, "bob").map((e) => [e.kind, e.signer_id])).toEqual([
      ["created", null],
      ["sent", null],
      ["invited", "bob"],
      ["viewed", "bob"],
      ["signed", "carol"],
      ["declined", "bob"],
    ]);
  });

  it("shows the reason for declining only to the person who wrote it", () => {
    const declined = (who: string) => activityFor(events, who).find((e) => e.kind === "declined")!;
    expect(reasonOf(declined("bob"))).toBe("The dates are wrong");
    expect(reasonOf(declined("carol"))).toBeNull();
  });

  it("has no reason when none was given", () => {
    expect(reasonOf(event("declined", "bob"))).toBeNull();
    expect(reasonOf(event("signed", "bob"))).toBeNull();
  });
});
