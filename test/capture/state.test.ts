import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { it } from "node:test";
import { setTimeout as delay } from "node:timers/promises";
import { SpanTree } from "../../src/capture/span.js";
import {
  currentParent,
  currentToolset,
  currentTree,
  useParent,
  useToolset,
  useTree,
} from "../../src/capture/state.js";

it("restores every binding after nesting and exceptions", () => {
  const tree = new SpanTree(),
    nested = new SpanTree();
  const tools = { tools: [], fingerprint: "a" };
  assert.equal(currentTree(), null);
  assert.equal(currentParent(), null);
  assert.equal(currentToolset(), null);
  useTree(tree, () =>
    useParent("outer", () =>
      useToolset(tools, () => {
        assert.throws(() =>
          useTree(nested, () => {
            assert.equal(currentTree(), nested);
            assert.equal(currentParent(), null);
            throw new Error();
          }),
        );
        useParent("inner", () => assert.equal(currentParent(), "inner"));
        useToolset(null, () => assert.equal(currentToolset(), null));
        assert.equal(currentTree(), tree);
        assert.equal(currentParent(), "outer");
        assert.equal(currentToolset(), tools);
      }),
    ),
  );
  assert.equal(currentTree(), null);
  assert.equal(currentParent(), null);
  assert.equal(currentToolset(), null);
});

it("isolates 100 interleaved promise chains and timers", async () => {
  await Promise.all(
    Array.from({ length: 100 }, async (_, i) => {
      const tree = new SpanTree(),
        id = String(i);
      const tools = { tools: [], fingerprint: id };
      await useTree(
        tree,
        () =>
          useParent(id, async () => {
            await Promise.resolve();
            const a = tree.open("tool", id, 1);
            await delay((i * 37) % 7);
            assert.equal(currentTree(), tree);
            assert.equal(currentParent(), id);
            assert.equal(currentToolset(), tools);
            tree.close(a, 2);
          }),
        tools,
      );
      assert.equal(currentTree(), null);
    }),
  );
});

it("emission and iterator advancement run in the calling context", async () => {
  const a = new SpanTree(),
    b = new SpanTree(),
    emitter = new EventEmitter();
  const seen: (SpanTree | null)[] = [];
  async function* turns() {
    yield currentTree();
    yield currentTree();
  }
  const iterator = useTree(a, () => {
    emitter.on("data", () => seen.push(currentTree()));
    return turns();
  });
  useTree(b, () => emitter.emit("data"));
  emitter.emit("data");
  assert.deepEqual(seen, [b, null]);
  assert.equal((await iterator.next()).value, null);
  assert.equal((await useTree(a, () => iterator.next())).value, a);
  a.ended = true;
  assert.equal(useTree(a, currentTree), null);
});
