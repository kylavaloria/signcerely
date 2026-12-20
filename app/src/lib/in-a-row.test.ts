import { describe, expect, it } from "vitest";
import { sequenceAfter, timeoutFor } from "./stellar/contract";
import { inARow } from "./in-a-row";

const tick = () => new Promise((r) => setTimeout(r, 1));

describe("inARow", () => {
  it("prepares each item with its position and records them in order", async () => {
    const log: string[] = [];
    const res = await inARow({
      items: ["a", "b", "c"],
      prepare: async (x, i) => {
        await tick();
        return `${x}${i}`;
      },
      approve: async (_x, xdr) => `signed:${xdr}`,
      record: async (x, s) => {
        await tick();
        log.push(`${x}=${s}`);
      },
    });
    expect(res.error).toBeNull();
    expect(res.recorded).toEqual(["a", "b", "c"]);
    expect(log).toEqual(["a=signed:a0", "b=signed:b1", "c=signed:c2"]);
  });

  it("keeps what was approved before a decline and stops there", async () => {
    const res = await inARow({
      items: [1, 2, 3, 4],
      prepare: async (x) => String(x),
      approve: async (x, xdr) => {
        if (x === 3) throw new Error("declined");
        return xdr;
      },
      record: async () => {},
    });
    expect(res.recorded).toEqual([1, 2]);
    expect((res.error as Error).message).toBe("declined");
  });

  it("stops at a failed prepare", async () => {
    const prepared: number[] = [];
    const res = await inARow({
      items: [1, 2, 3],
      prepare: async (x) => {
        if (x === 2) throw new Error("nope");
        prepared.push(x);
        return String(x);
      },
      approve: async (_x, xdr) => xdr,
      record: async () => {},
    });
    expect(res.recorded).toEqual([1]);
    expect(prepared).toEqual([1]); // nothing after the failure is prepared
  });

  it("skips later records once one fails (their sequence numbers no longer line up)", async () => {
    const res = await inARow({
      items: [1, 2, 3],
      prepare: async (x) => String(x),
      approve: async (_x, xdr) => xdr,
      record: async (x) => {
        if (x === 2) throw new Error("rejected");
      },
    });
    expect(res.recorded).toEqual([1]);
    expect((res.error as Error).message).toBe("rejected");
  });
});

describe("sequence helpers", () => {
  it("counts past the current sequence without losing precision", () => {
    expect(sequenceAfter("9007199254740993", 2)).toBe("9007199254740995");
    expect(sequenceAfter("100", 0)).toBe("100");
  });

  it("keeps later transactions valid longer", () => {
    expect(timeoutFor(0)).toBe(300);
    expect(timeoutFor(10)).toBeGreaterThan(timeoutFor(1));
  });
});
