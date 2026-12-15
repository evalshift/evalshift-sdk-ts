import assert from "node:assert/strict";
import { it } from "node:test";
import { canonicalJson } from "../../src/json/canonical.js";
import { toJsonValue } from "../../src/json/coerce.js";

function fail(): never {
  throw new Error("payload");
}
const cycle: unknown[] = [];
cycle.push(cycle);
const shared = { nested: [1] };
const cases: [unknown, unknown][] = [
  [null, null],
  [true, true],
  [2.5, 2.5],
  ["a\ud800x", "a\ufffdx"],
  [{ "\ud800": "x" }, { "\ufffd": "x" }],
  [
    [NaN, Infinity, -Infinity],
    [null, null, null],
  ],
  [undefined, null],
  [fail, null],
  [Symbol(), null],
  [
    [undefined, fail, Symbol()],
    [null, null, null],
  ],
  [{ a: undefined, b: fail, c: Symbol(), d: null }, { d: null }],
  [BigInt("12345678901234567890"), "12345678901234567890"],
  [new Date(0), "1970-01-01T00:00:00.000Z"],
  [new Date(NaN), null],
  [new Map([[1, "one"]]), { "1": "one" }],
  [new Set(["a", "b"]), ["a", "b"]],
  [new TypeError("no"), { name: "TypeError", message: "no" }],
  [new Uint8Array(2), "<2 bytes>"],
  [Buffer.alloc(4), "<4 bytes>"],
  [new ArrayBuffer(6), "<6 bytes>"],
  [new Int16Array(4), "<8 bytes>"],
  [{ toJSON: () => ({ n: 9n }) }, { n: "9" }],
  [{ toJSON: fail }, null],
  [
    {
      get bad() {
        return fail();
      },
      good: 123,
    },
    { bad: null, good: 123 },
  ],
  [new Proxy({}, { ownKeys: fail }), null],
  [cycle, ["[Circular]"]],
  [
    { a: shared, b: shared },
    { a: { nested: [1] }, b: { nested: [1] } },
  ],
  [{ ["__proto__"]: { x: true } }, { ["__proto__"]: { x: true } }],
];

it("takes a detached JSON snapshot that round-trips with the same hash input", () => {
  for (const [value, expected] of cases) {
    const snapshot = toJsonValue(value);
    assert.deepEqual(snapshot, expected);
    assert.equal(canonicalJson(snapshot), canonicalJson(JSON.parse(JSON.stringify(snapshot))));
  }
  const copy = toJsonValue(shared);
  shared.nested.push(2);
  assert.deepEqual(copy, { nested: [1] });
});
