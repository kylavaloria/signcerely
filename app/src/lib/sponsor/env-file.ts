import { parseEnv } from "node:util";

/** The value of `name` in the text of an env file, or null when it is missing or empty. */
export function readEnvValue(text: string, name: string): string | null {
  return parseEnv(text)[name]?.trim() || null;
}

/** Set `name` in the text of an env file and leave every other line as it is. */
export function setEnvValue(text: string, name: string, value: string): string {
  const newline = text.includes("\r\n") ? "\r\n" : "\n";
  const line = `${name}=${value}`;
  const existing = new RegExp(`^[ \\t]*(?:export[ \\t]+)?${name}[ \\t]*=.*$`, "m");
  // "." also matches a carriage return, so put it back when the file uses them.
  if (existing.test(text)) return text.replace(existing, (old) => line + (old.endsWith("\r") ? "\r" : ""));
  const gap = text === "" || text.endsWith("\n") ? "" : newline;
  return `${text}${gap}${line}${newline}`;
}
