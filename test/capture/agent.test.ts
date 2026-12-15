import assert from "node:assert/strict";
import { readdirSync } from "node:fs";
import { join } from "node:path";
import { it } from "node:test";
import { capture } from "../../src/capture/api.js";
import { currentTree } from "../../src/capture/state.js";
import { configure, resetConfig, SinkConfigurationError } from "../../src/config.js";
import { canonicalHash } from "../../src/json/hash.js";
import { withSeams } from "../../src/seams.js";
import { FileSink } from "../../src/sinks/file.js";
import { options, recording } from "./setup.js";

const turn = {
  ...options,
  conversationId: "c",
  turnIndex: 2,
  parentCaptureId: "cap_a",
  codeVersion: "v1",
};
it("preserves receiver, input snapshot and result", (t) =>
  recording(t, (sink) => {
    const run = capture.agent(options, function (this: { n: number }, x: { a: bigint }) {
      x.a = 3n;
      return this.n;
    });
    assert.equal(run.call({ n: 4 }, { a: 1n }), 4);
    const [e] = sink.captures;
    assert.ok(e);
    assert.equal(e.input_hash, canonicalHash({ a: "1" }));
    assert.equal(e.conversation_id, null);
    assert.match(e.capture_id, /^cap_[0-9a-f]{32}$/);
  }));
it("scopes explicit sessions and ignores repeated end and late callbacks", (t) =>
  recording(t, (sink) => {
    const s = capture.startSession(turn);
    assert.equal(currentTree(), null);
    const tree = s.run(currentTree);
    assert.ok(tree);
    assert.equal(s.run(currentTree), tree);
    s.end();
    s.end(new Error("late"));
    assert.equal(s.run(currentTree), null);
    assert.equal(sink.captures.length, 1);
  }));
it("records sync and async errors once with the original identity", (t) =>
  recording(t, async (sink) => {
    const err = new TypeError();
    function fail(): never {
      throw err;
    }
    const asyncFail = async () => fail();
    assert.throws(
      () => capture.agentSession(turn, fail),
      (e) => e === err,
    );
    await assert.rejects(capture.agentSession(turn, asyncFail), (e) => e === err);
    await assert.rejects(capture.agent(turn, asyncFail)(), (e) => e === err);
    assert.equal(sink.captures.length, 3);
    for (const e of sink.captures) {
      assert.deepEqual(
        [e.conversation_id, e.turn_index, e.parent_capture_id, e.code_version],
        ["c", 2, "cap_a", "v1"],
      );
      const event = e.trace.events[0];
      assert.ok(event?.type === "error");
      assert.equal(event.message, "TypeError");
    }
  }));
it("keeps a wrapped agent flat without affecting later sessions", (t) =>
  recording(t, async (sink, env) => {
    const run = capture.agent(turn, async (x: string) => x);
    assert.equal(await run("a"), "a");
    assert.equal(
      sink.captures[0]?.input_hash,
      canonicalHash({ agent_input: { args: ["a"] }, conversation_id: "c", turn_index: 2 }),
    );
    configure({ sink: new FileSink() });
    await run("a");
    capture.agentSession(turn, () => 1);
    await capture.agentSession(turn, async () => 2);
    const dir = join(String(env.EVALSHIFT_DIR), "captures", "test");
    const entries = readdirSync(dir);
    assert.equal(entries.filter((x) => x.endsWith(".json")).length, 1);
    const folder = entries.find((x) => x.startsWith("conv_"));
    assert.ok(folder);
    assert.equal(readdirSync(join(dir, folder)).length, 2);
  }));
it("bypasses capture without replacing the promise or binding input", (t) =>
  recording(t, async (sink, env) => {
    const p = Promise.resolve(2);
    let calls = 0;
    const run = capture.agent(
      {
        ...options,
        arguments: () => {
          calls++;
          return {};
        },
      },
      () => p,
    );
    env.EVALSHIFT_CAPTURE = "off";
    assert.equal(run(), p);
    assert.equal(capture.agentSession(options, currentTree), null);
    assert.equal(capture.agentSession(options, async () => currentTree()) instanceof Promise, true);
    env.EVALSHIFT_CAPTURE = "on";
    configure({ sampleRate: 0 });
    assert.equal(run(), p);
    assert.equal(capture.agentSession(turn, currentTree), null);
    assert.equal(await capture.agentSession(turn, async () => currentTree()), null);
    assert.equal(capture.startSession(options).run(currentTree), null);
    assert.equal(calls, 0);
    assert.equal(sink.captures.length, 0);
  }));
it("samples keyed sessions together but static decorator ids independently", (t) =>
  recording(t, async (sink) => {
    configure({ sampleRate: 0.5 });
    let draws = 0;
    await withSeams({ random: () => draws++ % 2 }, async () => {
      const run = capture.agent(turn, () => 1);
      run();
      run();
      assert.equal(sink.flush().length, 1);
      for (let i = 0; i < 5; i++) {
        capture.agentSession(turn, () => 1);
        await capture.agentSession(turn, async () => 1);
      }
      assert.ok([0, 10].includes(sink.flush().length));
      assert.equal(draws, 2);
    });
    withSeams(
      {
        random: () => {
          throw new Error();
        },
      },
      () => capture.agent(options, () => 1)(),
    );
    assert.equal(sink.flush().length, 1);
    configure({ sampleRate: 1 });
    capture.agent(options, () => 1)();
    assert.equal(sink.flush().length, 1);
  }));
it("validates settings before recording and blocks invalid store fallback", (t) =>
  recording(t, (_sink, env) => {
    env.EVALSHIFT_CAPTURE = "off";
    env.EVALSHIFT_CAPTURE_STORE = "gs://store";
    resetConfig();
    const bad = JSON.parse('{"suite":"s","tools":[]}');
    assert.throws(() => capture.agent(bad, () => 1), TypeError);
    assert.throws(() => capture.agentSession(bad, () => 1), TypeError);
    assert.throws(() => capture.agent({ ...bad, redact: null }, () => 1), TypeError);
    const run = capture.agent(options, () => 1);
    env.EVALSHIFT_CAPTURE = "1";
    assert.throws(() => capture.agent(options, () => 1), SinkConfigurationError);
    assert.throws(() => capture.agentSession(options, async () => 1), SinkConfigurationError);
    assert.throws(() => capture.startSession(options), SinkConfigurationError);
    withSeams({ logger: { warning: () => {}, debug: () => {} } }, () => assert.equal(run(), 1));
    assert.deepEqual(readdirSync(String(env.EVALSHIFT_DIR)), []);
  }));
it("filters empty and failed runs only when requested", (t) =>
  recording(t, async (sink) => {
    const run = capture.agent(options, () => 42);
    run();
    assert.equal(sink.flush().length, 1);
    configure({ requireModelCall: true });
    assert.equal(run(), 42);
    await capture.agent(options, async () => 42)();
    assert.throws(() =>
      capture.agentSession(options, () => {
        throw new Error();
      }),
    );
    assert.equal(sink.captures.length, 0);
  }));
