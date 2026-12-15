import assert from "node:assert/strict";
import { it } from "node:test";
import { capture } from "../../src/capture/api.js";
import { configure, resetConfig, SinkConfigurationError } from "../../src/config.js";
import { options, recording } from "./setup.js";

it("keeps receiver and results, maps arguments only while recording", (t) =>
  recording(t, (sink) => {
    let binds = 0;
    const run = capture.tool(
      {
        arguments: (x: number) => {
          binds++;
          return { x };
        },
      },
      function plus(this: { n: number }, x: number) {
        return this.n + x;
      },
    );
    assert.equal(run.call({ n: 3 }, 5), 8);
    assert.equal(binds, 0);
    assert.equal(
      capture.agentSession(options, () => run.call({ n: 5 }, 6)),
      11,
    );
    const [call, result] = sink.captures[0]?.trace.events ?? [];
    assert.ok(call?.type === "tool_call" && result?.type === "tool_result");
    assert.equal(call.name, "plus");
    assert.deepEqual(call.arguments, { x: 6 });
    assert.equal(result.call_id, call.call_id);
    assert.equal(result.result, 11);
    assert.equal(binds, 1);
    assert.throws(() => capture.tool({}, () => 1), TypeError);
    configure({ requireModelCall: true });
    capture.agent(options, () => run.call({ n: 0 }, 3))();
    assert.equal(sink.captures.length, 1);
  }));
it("records nested errors and falls back when mapping fails", (t) =>
  recording(t, (sink) => {
    const err = new Error("failed");
    const inner = capture.tool(
      {
        name: "inner",
        arguments() {
          throw new Error();
        },
      },
      (n: number) => {
        if (n) throw err;
        return n;
      },
    );
    const outer = capture.tool("outer", () => inner(1));
    assert.throws(
      () => capture.agentSession(options, outer),
      (e) => e === err,
    );
    const [a, b, c, d] = sink.captures[0]?.trace.events ?? [];
    assert.ok(
      a?.type === "tool_call" &&
        b?.type === "tool_call" &&
        c?.type === "tool_result" &&
        d?.type === "tool_result",
    );
    assert.equal(b.parent_call_id, a.call_id);
    assert.deepEqual(b.arguments, { args: [1] });
    assert.equal(c.error, "failed");
    assert.equal(d.error, "failed");
    assert.equal(c.result, null);
  }));
it("isolates nested parallel calls and records one result per call", (t) =>
  recording(t, async (sink) => {
    const child = capture.tool("child", async (n: number) => n);
    const parent = capture.tool("parent", async (n: number) => {
      await Promise.resolve();
      return Promise.all([child(n), child(n)]);
    });
    assert.deepEqual(
      await capture.agentSession(options, () => Promise.all([parent(1), parent(2), child(3)])),
      [[1, 1], [2, 2], 3],
    );
    const events = sink.captures[0]?.trace.events ?? [];
    assert.deepEqual(
      events.map((e) => e.sequence_index),
      Array.from({ length: 14 }, (_, i) => i),
    );
    const calls = events.filter((e) => e.type === "tool_call");
    assert.equal(calls.length, 7);
    assert.equal(calls.filter((e) => !e.parent_call_id).length, 3);
    for (const call of calls) {
      const result = events.find((e) => e.type === "tool_result" && e.call_id === call.call_id);
      assert.ok(result?.type === "tool_result");
      if (call.parent_call_id) {
        const owner = calls.find((e) => e.call_id === call.parent_call_id);
        assert.equal(owner?.name, "parent");
        assert.deepEqual(owner?.arguments, call.arguments);
        assert.deepEqual(call.arguments, { args: [result.result] });
      }
    }
    const error = new Error("rejected");
    const p = Promise.reject(error);
    const fail = capture.tool("fail", () => p);
    assert.equal(capture.agentSession(options, fail), p);
    await assert.rejects(p, (e) => e === error);
    const result = sink.captures[1]?.trace.events[1];
    assert.ok(result?.type === "tool_result");
    assert.equal(result.error, "rejected");
  }));
it("rejects a bad store at decoration", (t) =>
  recording(t, (_, env) => {
    env.EVALSHIFT_CAPTURE_STORE = "bad";
    resetConfig();
    assert.throws(() => capture.tool("tool", () => 1), SinkConfigurationError);
  }));
