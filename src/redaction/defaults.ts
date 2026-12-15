import type { Redactor } from "./base.js";

// Python's word boundaries include Unicode letters and numbers. Avoid retrying a long
// email candidate at each character if there is no @ sign.
const email = /(?<![\p{L}\p{N}_.+-])[\p{L}\p{N}_.+-]+@[\p{L}\p{N}_-]+\.[\p{L}\p{N}_.-]+/gu;
// biome-ignore lint/suspicious/noControlCharactersInRegex: Python whitespace includes these four separators.
const bearer = /(?<![\p{L}\p{N}_])Bearer[\p{White_Space}\u001c-\u001f]+[A-Za-z0-9._~+/-]+=*/giu;
const openai =
  /(?<![\p{L}\p{N}_])sk-[A-Za-z0-9_-]{16,}(?:(?<=[\p{L}\p{N}_])(?![\p{L}\p{N}_])|(?<=-)(?=[\p{L}\p{N}_]))/gu;
const aws = /(?<![\p{L}\p{N}_])AKIA[0-9A-Z]{16}(?![\p{L}\p{N}_])/gu;

export const defaultRedactor: Redactor = (value) => {
  if (typeof value === "string") {
    return value
      .replace(email, "[REDACTED_EMAIL]")
      .replace(bearer, "Bearer [REDACTED_KEY]")
      .replace(openai, "[REDACTED_KEY]")
      .replace(aws, "[REDACTED_KEY]");
  }
  if (Array.isArray(value)) return value.map(defaultRedactor);
  if (value !== null && typeof value === "object") {
    const proto = Object.getPrototypeOf(value);
    if (proto === null || proto === Object.prototype) {
      return Object.fromEntries(
        Object.entries(value).map(([key, item]) => [key, defaultRedactor(item)]),
      );
    }
  }
  return value;
};
