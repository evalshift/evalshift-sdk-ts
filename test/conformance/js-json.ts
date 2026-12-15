/**
 * The `js_json/1` encoding of the conformance export (see `conformance/README.md`).
 *
 * `decode` turns an encoded `args` value into what a TypeScript caller would pass.
 * `assertMatches` compares a TypeScript result with an encoded `expect` value.
 */
import assert from "node:assert/strict";

/** A Python object the export could only write as text. Only non-portable cases carry one. */
export class Opaque {
  constructor(readonly text: string) {}
  toString(): string {
    return this.text;
  }
}

type Tagged = { readonly [tag: string]: unknown };

function tagOf(value: unknown): string | null {
  if (value === null || typeof value !== "object" || Array.isArray(value)) return null;
  const keys = Object.keys(value);
  return keys.length === 1 && (keys[0] as string).startsWith("$") ? (keys[0] as string) : null;
}

function parseFloatRepr(text: string): number {
  if (text === "nan") return Number.NaN;
  if (text === "inf") return Number.POSITIVE_INFINITY;
  if (text === "-inf") return Number.NEGATIVE_INFINITY;
  const value = Number(text);
  assert.ok(!Number.isNaN(value), `not a float repr: ${text}`);
  return value;
}

/** Decode an encoded value. A `$int` becomes a bigint, a `$tuple` an array, a `$bytes` bytes. */
export function decode(encoded: unknown): unknown {
  if (Array.isArray(encoded)) return encoded.map(decode);
  if (encoded === null || typeof encoded !== "object") return encoded;
  const tag = tagOf(encoded);
  const body = tag === null ? undefined : (encoded as Tagged)[tag];
  switch (tag) {
    case null:
      return Object.fromEntries(Object.entries(encoded).map(([key, item]) => [key, decode(item)]));
    case "$int":
      return BigInt(body as string);
    case "$float":
      return parseFloatRepr(body as string);
    case "$tuple":
      return (body as unknown[]).map(decode);
    case "$bytes":
      return Uint8Array.from(Buffer.from(body as string, "hex"));
    case "$opaque":
      return new Opaque(body as string);
    case "$dict": {
      const entries = (body as [unknown, unknown][]).map(
        ([key, item]) => [decode(key), decode(item)] as const,
      );
      // A JavaScript object lists integer-like keys first; that is the order a caller would get.
      return entries.every(([key]) => typeof key === "string")
        ? Object.fromEntries(entries as (readonly [string, unknown])[])
        : new Map(entries);
    }
    default:
      throw new Error(`unknown js_json tag ${tag}`);
  }
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return (
    value !== null && typeof value === "object" && !Array.isArray(value) && !(value instanceof Map)
  );
}

function ownKeys(value: Record<string, unknown>): string[] {
  return Object.keys(value).filter((key) => value[key] !== undefined);
}

/**
 * Fail unless `actual` is the value `expected` encodes.
 *
 * A float is compared by value (`2` matches `{"$float": "2.0"}`). With `ordered`, the keys of
 * every plain object must come in the expected order.
 */
export function assertMatches(
  actual: unknown,
  expected: unknown,
  ordered: boolean,
  path = "$",
): void {
  const tag = tagOf(expected);
  if (tag !== null) {
    const body = (expected as Tagged)[tag];
    switch (tag) {
      case "$float": {
        const want = parseFloatRepr(body as string);
        assert.equal(typeof actual, "number", `${path}: expected a number`);
        assert.ok(
          Number.isNaN(want) ? Number.isNaN(actual) : actual === want,
          `${path}: ${String(actual)} is not ${body as string}`,
        );
        return;
      }
      case "$int": {
        const got =
          typeof actual === "number" && Number.isInteger(actual) ? BigInt(actual) : actual;
        assert.equal(got, BigInt(body as string), path);
        return;
      }
      case "$tuple":
        assertMatches(actual, body, ordered, path);
        return;
      case "$bytes":
        assert.ok(actual instanceof Uint8Array, `${path}: expected bytes`);
        assert.equal(Buffer.from(actual).toString("hex"), body, path);
        return;
      case "$dict": {
        const want = body as [unknown, unknown][];
        const got =
          actual instanceof Map
            ? actual
            : new Map(Object.entries(isPlainObject(actual) ? actual : {}));
        assert.ok(
          actual instanceof Map || isPlainObject(actual),
          `${path}: expected an object or a Map`,
        );
        assert.equal(got.size, want.length, `${path}: number of keys`);
        for (const [key, item] of want) {
          const decodedKey = decode(key);
          assert.ok(got.has(decodedKey), `${path}: missing key ${String(decodedKey)}`);
          assertMatches(got.get(decodedKey), item, ordered, `${path}[${String(decodedKey)}]`);
        }
        return;
      }
      default:
        assert.fail(`${path}: a ${tag} value cannot be compared; the case must be portable: false`);
    }
  }
  if (Array.isArray(expected)) {
    assert.ok(Array.isArray(actual), `${path}: expected an array`);
    assert.equal(actual.length, expected.length, `${path}: length`);
    for (const [index, item] of expected.entries()) {
      assertMatches(actual[index], item, ordered, `${path}[${index}]`);
    }
    return;
  }
  if (expected !== null && typeof expected === "object") {
    assert.ok(isPlainObject(actual), `${path}: expected an object`);
    const want = Object.keys(expected);
    const got = ownKeys(actual);
    assert.deepEqual(
      ordered ? got : [...got].sort(),
      ordered ? want : [...want].sort(),
      `${path}: keys`,
    );
    for (const key of want) {
      assertMatches(
        actual[key],
        (expected as Record<string, unknown>)[key],
        ordered,
        `${path}.${key}`,
      );
    }
    return;
  }
  assert.equal(actual, expected, path);
}
