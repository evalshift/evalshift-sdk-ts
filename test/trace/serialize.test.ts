import assert from "node:assert/strict";
import { it } from "node:test";
import { SpanTree } from "../../src/capture/span.js";
import { buildCapture } from "../../src/trace/serialize.js";

it("assigns distinct orders, keeps parents and only persists model runs when requested", () => {
  const tree = new SpanTree();
  assert.equal(tree.isPersistable(), false);
  const a = tree.open("tool", "a", 0);
  const b = tree.open("tool", "b", 0, {}, a.id, { key: 1 });
  tree.close(b, 0);
  tree.close(a, 0);
  assert.deepEqual([...tree], [a, b]);
  assert.deepEqual([a.startOrder, b.startOrder, b.endOrder, a.endOrder], [1, 2, 3, 4]);
  assert.equal(b.parent, "a");
  assert.equal(b.metadata.key, 1);
  assert.equal(tree.isPersistable(), false);
  tree.open("error", "e", 1, { message: "x" });
  assert.equal(tree.isPersistable(), false);
  tree.open("model_call", "m", 2, { model_id: "x", tools_offered: [] });
  assert.equal(tree.isPersistable(), true);
  const opts = { suite: "s", agentInput: { x: 1 }, conversation_id: "c", turn_index: 0 };
  const value = buildCapture(tree, opts);
  assert.deepEqual(JSON.parse(JSON.stringify(value)), value);
  assert.deepEqual(value.trace.events.at(-1)?.type, "model_call");
  assert.notEqual(buildCapture(tree, { ...opts, turn_index: 1 }).input_hash, value.input_hash);
  assert.notEqual(
    buildCapture(tree, { ...opts, conversation_id: "d" }).input_hash,
    value.input_hash,
  );
});
