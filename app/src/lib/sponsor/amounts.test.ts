import { describe, expect, it } from "vitest";
import { stroopsToXlm, xlmToStroops } from "./amounts";

describe("sponsor amounts", () => {
  it("converts XLM to stroops without rounding", () => {
    expect(xlmToStroops("0.2")).toBe(2_000_000n);
    expect(xlmToStroops("100")).toBe(1_000_000_000n);
    expect(xlmToStroops("0.0000001")).toBe(1n);
  });
  it("refuses text that isn't an amount", () => {
    for (const bad of ["", "-1", "1e3", "0.00000001", "abc", "1,000"]) expect(xlmToStroops(bad)).toBeNull();
  });
  it("converts stroops back to XLM", () => {
    expect(stroopsToXlm(2_000_000n)).toBe("0.2");
    expect(stroopsToXlm(1_000_000_000n)).toBe("100");
    expect(stroopsToXlm(1n)).toBe("0.0000001");
  });
});
