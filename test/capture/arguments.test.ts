import assert from "node:assert/strict";
import { it } from "node:test";
import { bindArguments, snapshot } from "../../src/capture/arguments.js";
import { withSeams } from "../../src/seams.js";

it("preserves one plain object and uses positional args for other inputs", () => {
  assert.deepEqual(bindArguments([]), {});
  assert.deepEqual(bindArguments([Object.assign(Object.create(null), { n: 2 })]), { n: 2 });
  assert.deepEqual(bindArguments([null]), { args: [null] });
  assert.deepEqual(bindArguments([[1, 2]]), { args: [[1, 2]] });
  assert.deepEqual(bindArguments([1, "x"]), { args: [1, "x"] });
  class Input {
    n = 2;
  }
  assert.deepEqual(bindArguments([new Input()]), { args: [{ n: 2 }] });
});
it("snapshots at record time including override results", () => {
  const value = { x: [1] };
  const a = snapshot(value),
    b = bindArguments([value]),
    c = bindArguments([value], (v) => ({ custom: v }));
  value.x.push(2);
  assert.deepEqual(a, { x: [1] });
  assert.deepEqual(b, a);
  assert.deepEqual(c, { custom: a });
});
it("falls back when a mapper throws or produces a non-object", () => {
  const logged: string[] = [];
  withSeams({ logger: { debug: (m) => logged.push(m), warning: assert.fail } }, () => {
    for (const fn of [
      () => {
        throw new Error("sensitive");
      },
      () => JSON.parse("0"),
    ]) {
      assert.deepEqual(bindArguments([123], fn), { args: [123] });
    }
  });
  assert.equal(logged.length, 2);
  assert.doesNotMatch(logged.join(" "), /sensitive|123/);
});
