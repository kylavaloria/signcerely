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
  // "." stops before \r and \n, so Windows line endings stay.
  if (existing.test(text)) return text.replace(existing, () => line);
  const gap = text === "" || text.endsWith("\n") ? "" : newline;
  return `${text}${gap}${line}${newline}`;
}
