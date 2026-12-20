import { describe, expect, it } from "vitest";
import { MAX_BATCH, firstEmailSlots, layoutProblem, queueState, titleFromFilename, uniqueNames } from "./batch-rules";

const slots = (...s: string[]) => s.map((status, slot) => ({ slot, status }));

describe("queueState", () => {
  it("is ready in any order even if others haven't signed", () => {
    expect(queueState({ docStatus: "pending", inOrder: false, mySlot: 2, slots: slots("invited", "invited", "invited") })).toBe("ready");
  });

  it("waits in order until everyone before has signed", () => {
    expect(queueState({ docStatus: "pending", inOrder: true, mySlot: 1, slots: slots("viewed", "waiting") })).toBe("waiting");
    expect(queueState({ docStatus: "pending", inOrder: true, mySlot: 1, slots: slots("signed", "invited") })).toBe("ready");
  });

  it("shows signed even after the document completes", () => {
    expect(queueState({ docStatus: "completed", inOrder: true, mySlot: 0, slots: slots("signed", "signed") })).toBe("signed");
  });

  it("is closed when the document stopped before they signed", () => {
    expect(queueState({ docStatus: "declined", inOrder: false, mySlot: 0, slots: slots("invited", "declined") })).toBe("closed");
    expect(queueState({ docStatus: "cancelled", inOrder: false, mySlot: 0, slots: slots("invited", "invited") })).toBe("closed");
  });
});

describe("firstEmailSlots", () => {
  it("emails everyone in any order, only the first in order", () => {
    expect(firstEmailSlots(false, [2, 0, 1])).toEqual([0, 1, 2]);
    expect(firstEmailSlots(true, [2, 0, 1])).toEqual([0]);
  });
});

describe("layoutProblem", () => {
  const f = (name: string, pageCount: number) => ({ name, pageCount });

  it("accepts matching files", () => {
    expect(layoutProblem([f("a.pdf", 1), f("b.pdf", 1)])).toBeNull();
  });

  it("needs at least 2 and at most the limit", () => {
    expect(layoutProblem([f("a.pdf", 1)])).toMatch(/at least 2/);
    expect(layoutProblem(Array.from({ length: MAX_BATCH + 1 }, (_, i) => f(`${i}.pdf`, 1)))).toMatch(/up to 50/);
  });

  it("names the file whose page count differs", () => {
    expect(layoutProblem([f("a.pdf", 1), f("b.pdf", 1), f("c.pdf", 2)])).toMatch(/a\.pdf has 1, c\.pdf has 2/);
  });
});

describe("titleFromFilename", () => {
  it("drops the extension and underscores", () => {
    expect(titleFromFilename("cert_juan__dela cruz.PDF")).toBe("cert juan dela cruz");
  });
});

describe("uniqueNames", () => {
  it("numbers repeated file names so none overwrite each other in the zip", () => {
    expect(uniqueNames(["a-signed.pdf", "b-signed.pdf", "A-signed.pdf"])).toEqual(["a-signed.pdf", "b-signed.pdf", "A-signed-2.pdf"]);
  });
});
