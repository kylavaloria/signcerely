import { inspect } from "node:util";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { Keypair } from "@stellar/stellar-sdk";
import { SponsorKey } from "./key";

const secret = Keypair.random().secret();

describe("sponsor secret key", () => {
  it("never shows up when the key is printed or turned into JSON", () => {
    const key = new SponsorKey(secret);
    for (const text of [inspect({ key }, { depth: 10, showHidden: true }), String(key), JSON.stringify({ key })]) {
      expect(text).not.toContain(secret);
      expect(text).toContain(key.publicKey);
    }
  });
  it("isn't repeated in the error for a broken key", () => {
    const broken = `${secret.slice(0, -1)}!`;
    expect(() => new SponsorKey(broken)).toThrow("SPONSOR_SECRET_KEY isn't a valid Stellar secret key.");
  });
  it("is never read by browser code", () => {
    const src = fileURLToPath(new URL("../..", import.meta.url));
    const files = readdirSync(src, { recursive: true, encoding: "utf8" }).filter((f) => /\.tsx?$/.test(f));
    const browser = files.map((f) => readFileSync(join(src, f), "utf8")).filter((text) => /^\s*["']use client["']/.test(text));
    expect(browser.length).toBeGreaterThan(0);
    for (const text of browser) expect(text).not.toMatch(/lib\/sponsor|SPONSOR_/);
  });
});
