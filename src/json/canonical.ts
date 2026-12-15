/**
 * Canonical JSON: the text every hash and fingerprint is taken over.
 *
 * The CLI re-reads a capture with Python's `json.loads` and hashes what it read with
 * `json.dumps(value, sort_keys=True, separators=(",", ":"), default=str, ensure_ascii=False)`.
 * `canonicalJson` writes that same text for a value `JSON.parse` could have returned, so a hash
 * computed here equals the one the CLI computes from the file.
 */

/** A value `JSON.parse` can return. */
export type JsonValue =
  | null
  | boolean
  | number
  | string
  | readonly JsonValue[]
  | { readonly [key: string]: JsonValue };

/** Order two strings by Unicode code point, as Python orders `str`. */
export function compareCodePoints(a: string, b: string): number {
  let i = 0;
  while (i < a.length && i < b.length) {
    const x = a.codePointAt(i) as number;
    const y = b.codePointAt(i) as number;
    if (x !== y) return x < y ? -1 : 1;
    i += x > 0xffff ? 2 : 1;
  }
  return a.length - b.length;
}

const SHORT_ESCAPES: Readonly<Record<string, string>> = {
  '"': '\\"',
  "\\": "\\\\",
  "\b": "\\b",
  "\f": "\\f",
  "\n": "\\n",
  "\r": "\\r",
  "\t": "\\t",
};

// Python escapes the quote, the backslash and the controls below U+0020. Everything else is
// written raw (ensure_ascii=False), including U+007F, U+2028 and U+2029.
// biome-ignore lint/suspicious/noControlCharactersInRegex: the control range is the point.
const NEEDS_ESCAPE = /["\\\u0000-\u001f]/g;

function quote(text: string): string {
  const body = text.replace(
    NEEDS_ESCAPE,
    (ch) => SHORT_ESCAPES[ch] ?? `\\u${ch.charCodeAt(0).toString(16).padStart(4, "0")}`,
  );
  return `"${body}"`;
}

/**
 * The text Python writes for a number it read from the text JavaScript wrote.
 *
 * JavaScript writes a whole number without a fraction, so Python reads an `int` and writes the
 * same digits. For the rest, both languages write the shortest digits that round-trip; they
 * differ only below 1e-4, where Python switches to exponent form (JavaScript waits until 1e-6)
 * and pads the exponent to two digits.
 */
function formatNumber(value: number): string {
  if (!Number.isFinite(value)) return "null"; // what JSON.stringify writes for NaN and ±Infinity
  if (Number.isInteger(value) || Math.abs(value) >= 1e-4) return JSON.stringify(value);
  const [mantissa, exponent] = value.toExponential().split("e") as [string, string];
  return `${mantissa}e-${exponent.slice(1).padStart(2, "0")}`;
}

/** The canonical JSON text of `value`. */
export function canonicalJson(value: JsonValue): string {
  if (value === null) return "null";
  if (typeof value === "boolean") return value ? "true" : "false";
  if (typeof value === "number") return formatNumber(value);
  if (typeof value === "string") return quote(value);
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(",")}]`;
  const object = value as { readonly [key: string]: JsonValue };
  const keys = Object.keys(object).sort(compareCodePoints);
  return `{${keys.map((key) => `${quote(key)}:${canonicalJson(object[key] as JsonValue)}`).join(",")}}`;
}
