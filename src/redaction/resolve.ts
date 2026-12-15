import type { Redactor } from "./base.js";
import { defaultRedactor } from "./defaults.js";

export function resolveRedactor(redact: unknown): Redactor | null {
  if (redact === true) return defaultRedactor;
  if (redact === false) return null;
  if (typeof redact === "function") return redact as Redactor;
  throw new TypeError(
    `redact is required and must be true (mask emails and API keys), false (capture verbatim), or a function (value) => value; got ${redact === null ? "null" : typeof redact}`,
  );
}
