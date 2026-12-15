import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { assertMatches, decode, Opaque } from "./js-json.js";

describe("js_json/1", () => {
  it("decodes every tag", () => {
    assert.equal(decode({ $int: "9007199254740993" }), 9007199254740993n);
    assert.equal(decode({ $float: "2.0" }), 2);
    assert.ok(Number.isNaN(decode({ $float: "nan" })));
    assert.equal(decode({ $float: "-inf" }), Number.NEGATIVE_INFINITY);
    assert.ok(Object.is(decode({ $float: "-0.0" }), -0));
    assert.deepEqual(decode({ $tuple: [1, { $float: "1.5" }] }), [1, 1.5]);
    assert.deepEqual(decode({ $bytes: "00ff" }), Uint8Array.from([0, 255]));
    assert.deepEqual(
      decode({
        $dict: [
          ["2", "b"],
          ["1", "a"],
        ],
      }),
      { "1": "a", "2": "b" },
    );
    assert.deepEqual(decode({ $dict: [[1, "a"]] }), new Map([[1, "a"]]));
    assert.ok(decode({ $opaque: "<object>" }) instanceof Opaque);
    assert.deepEqual(decode({ a: [{ $float: "0.5" }], b: null }), { a: [0.5], b: null });
  });

  it("compares a float by value", () => {
    assertMatches(2, { $float: "2.0" }, false);
    assertMatches(Number.NaN, { $float: "nan" }, false);
    assert.throws(() => assertMatches(2.5, { $float: "2.0" }, false));
    assert.throws(() => assertMatches("2", { $float: "2.0" }, false));
  });

  it("checks key order only when the family is ordered", () => {
    assertMatches({ b: 1, a: 2 }, { a: 2, b: 1 }, false);
    assert.throws(() => assertMatches({ b: 1, a: 2 }, { a: 2, b: 1 }, true));
    assertMatches({ a: 2, b: 1 }, { a: 2, b: 1 }, true);
  });

  it("treats an undefined property as absent and null as a value", () => {
    assertMatches({ a: 1, b: undefined }, { a: 1 }, true);
    assert.throws(() => assertMatches({ a: 1 }, { a: 1, b: null }, false));
    assert.throws(() => assertMatches(undefined, null, false));
  });

  it("refuses to compare an opaque value", () => {
    assert.throws(() => assertMatches("x", { $opaque: "x" }, false), /portable: false/);
  });
});
