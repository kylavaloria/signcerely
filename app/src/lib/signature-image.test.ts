import { describe, expect, it } from "vitest";
import { isInkOnly, keepInk } from "./signature-image";

type Color = [number, number, number, number];
const CLEAR: Color = [0, 0, 0, 0];
const INK = [0x14, 0x26, 0x4f];
const W = 80;
const H = 40;

/** A made-up signature: a diagonal line two pixels thick. */
const onLine = (x: number, y: number) => x >= 10 && x < 70 && Math.abs(y - (5 + x / 3)) < 1;

function image(pixel: (x: number, y: number) => Color) {
  const data = new Uint8ClampedArray(W * H * 4);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) data.set(pixel(x, y), (y * W + x) * 4);
  return { data, width: W, height: H };
}

/** Every line pixel is kept in ink color, and everything else is gone. */
function expectOnlyTheLine(img: ReturnType<typeof image>) {
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const p = [...img.data.slice((y * W + x) * 4, (y * W + x) * 4 + 4)];
      if (onLine(x, y)) expect(p).toEqual([...INK, 255]);
      else expect(p[3]).toBe(0);
    }
  }
}

describe("uploaded signature images", () => {
  it("keeps dark ink on white paper", () => {
    const img = image((x, y) => (onLine(x, y) ? [20, 20, 20, 255] : [250, 250, 250, 255]));
    keepInk(img);
    expectOnlyTheLine(img);
  });

  it("keeps black ink on a transparent background", () => {
    const img = image((x, y) => (onLine(x, y) ? [0, 0, 0, 255] : CLEAR));
    keepInk(img);
    expectOnlyTheLine(img);
  });

  it("keeps light or uneven ink on a transparent background", () => {
    const img = image((x, y) => (onLine(x, y) ? [x * 3, x * 3, 255, 255] : CLEAR));
    keepInk(img);
    expectOnlyTheLine(img);
  });

  it("keeps the soft edges of a transparent signature", () => {
    const img = image((x, y) => (onLine(x, y) ? [0, 0, 0, 120] : CLEAR));
    keepInk(img);
    const i = (15 * W + 30) * 4;
    expect([...img.data.slice(i, i + 4)]).toEqual([...INK, 120]);
  });

  it("removes the paper when only the edges around it are transparent", () => {
    const edge = (x: number, y: number) => x < 8 || x >= 72 || y < 4 || y >= 36;
    const img = image((x, y) => (edge(x, y) ? CLEAR : onLine(x, y) ? [20, 20, 20, 255] : [190, 190, 190, 255]));
    expect(isInkOnly(img)).toBe(false);
    keepInk(img);
    expectOnlyTheLine(img);
  });

  it("finds nothing in a blank page or a fully transparent image", () => {
    for (const blank of [[250, 250, 250, 255] as Color, CLEAR]) {
      const img = image(() => blank);
      keepInk(img);
      expect(img.data.every((v, i) => i % 4 !== 3 || v === 0)).toBe(true);
    }
  });
});
