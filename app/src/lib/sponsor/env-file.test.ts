import { describe, expect, it } from "vitest";
import { readEnvValue, setEnvValue } from "./env-file";

describe("saving the sponsor key to the env file", () => {
  it("adds the line and keeps the rest of the file", () => {
    expect(setEnvValue("A=1\n# note\nB=2", "KEY", "x")).toBe("A=1\n# note\nB=2\nKEY=x\n");
    expect(setEnvValue("", "KEY", "x")).toBe("KEY=x\n");
  });
  it("fills in an empty line instead of adding a second one", () => {
    expect(setEnvValue("A=1\nKEY=\nB=2\n", "KEY", "x")).toBe("A=1\nKEY=x\nB=2\n");
  });
  it("keeps Windows line endings", () => {
    expect(setEnvValue("A=1\r\nKEY=\r\nB=2\r\n", "KEY", "x")).toBe("A=1\r\nKEY=x\r\nB=2\r\n");
    expect(setEnvValue("A=1\r\n", "KEY", "x")).toBe("A=1\r\nKEY=x\r\n");
  });
  it("doesn't mistake a longer name or a comment for the key", () => {
    expect(setEnvValue("MY_KEY=1\n# KEY=old\n", "KEY", "x")).toBe("MY_KEY=1\n# KEY=old\nKEY=x\n");
  });
  it("reads a saved value and treats an empty one as missing", () => {
    expect(readEnvValue("A=1\r\nKEY=x\r\n", "KEY")).toBe("x");
    expect(readEnvValue("KEY=\n", "KEY")).toBeNull();
    expect(readEnvValue("", "KEY")).toBeNull();
  });
});
