import assert from "node:assert/strict";
import { it } from "node:test";
import { canonicalJson, compareCodePoints } from "../../src/json/canonical.js";

it("handles non-finite numbers, negative zero and lone surrogate keys", () => {
  assert.equal(canonicalJson(Number.NaN), "null");
  assert.equal(canonicalJson(-0), "0");
  assert.equal(canonicalJson({ "\ue000": 1, "\ud800": 2 }), '{"\ud800":2,"\ue000":1}');
});
it("orders 1,000 seeded string pairs by Unicode code point", () => {
  let seed = 742;
  function draw(n: number) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return Math.floor((seed / 2 ** 32) * n);
  }
  function word() {
    return Array.from({ length: draw(10) }, () =>
      String.fromCodePoint(
        [draw(128), 0xe000 + draw(8192), 0x10000 + draw(0x100000)][draw(3)] ?? 0,
      ),
    ).join("");
  }
  const points = (s: string) => Array.from(s, (c) => c.codePointAt(0) ?? 0);
  for (let i = 0; i < 1000; i++) {
    const a = word(),
      b = word();
    const x = points(a),
      y = points(b);
    let at = 0;
    while (at < x.length && x[at] === y[at]) at++;
    assert.equal(Math.sign(compareCodePoints(a, b)), Math.sign((x[at] ?? -1) - (y[at] ?? -1)));
  }
});
