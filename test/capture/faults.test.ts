import assert from "node:assert/strict";
import { it } from "node:test";
import { capture } from "../../src/capture/api.js";
import { recordModelCall } from "../../src/capture/model.js";
import { currentTree } from "../../src/capture/state.js";
import { configure, currentConfig, resetConfig } from "../../src/config.js";
import { type Seams, withSeams } from "../../src/seams.js";
import { options, recording } from "./setup.js";

function fault(): never {
  throw new Error("SDK fault");
}
const model = { modelId: "m", tools: null };
const hostError = new TypeError();
async function exercise() {
  let calls = 0;
  const host = capture.tool("work", (fail: boolean) => {
    calls++;
    recordModelCall(model);
    return capture.modelCall(model, (c) => {
      c.addText("text");
      c.setGenerationConfig({
        get temperature() {
          return fault();
        },
      });
      c.setUsage({
        get inputTokens() {
          return fault();
        },
      });
      c.setRequestedToolCalls([
        {
          get name() {
            return fault();
          },
        },
      ]);
      if (fail) throw hostError;
      return 7;
    });
  });
  const sync = capture.agent(options, host);
  const asyncRun = capture.agent(options, async (fail: boolean) => {
    await Promise.resolve();
    return host(fail);
  });
  assert.equal(sync(false), 7);
  assert.throws(
    () => sync(true),
    (e) => e === hostError,
  );
  assert.equal(await asyncRun(false), 7);
  await assert.rejects(asyncRun(true), (e) => e === hostError);
  assert.equal(
    capture.agentSession(options, () => host(false)),
    7,
  );
  assert.equal(calls, 5);
  assert.equal(currentTree(), null);
}
const faults: Partial<Seams>[] = [
  { env: fault },
  { randomHex: fault },
  { random: fault },
  { now: fault },
  { logger: { debug: fault, warning: fault } },
];
for (const change of faults) {
  it(`isolates a broken ${Object.keys(change)[0]} seam from host results and errors`, (t) =>
    recording(t, async () => {
      const stderr = t.mock.method(console, "error", () => {});
      configure({ sampleRate: 0.5 });
      await withSeams({ random: () => 0, ...change }, exercise);
      assert.equal(stderr.mock.callCount(), 0);
    }));
}
it("does not turn a broken environment lookup into a setup exception", (t) =>
  recording(t, async (_, env) => {
    env.EVALSHIFT_CAPTURE_STORE = "bad";
    resetConfig();
    await withSeams({ env: fault }, exercise);
  }));
it("survives failing disk and custom sinks, retention and hygiene setup", (t) =>
  recording(t, async () => {
    const stderr = t.mock.method(console, "error", () => {});
    for (const write of [
      fault,
      () => {
        throw Object.assign(new Error(), { code: "ENOSPC" });
      },
      () => "/capture.json",
    ]) {
      configure({ sink: { write, suiteDir: fault }, maxCaptures: 1 });
      await exercise();
    }
    const state = currentConfig();
    const saved = Object.getOwnPropertyDescriptor(state, "maxCaptures");
    assert.ok(saved);
    Object.defineProperty(state, "maxCaptures", { get: fault, configurable: true });
    try {
      await exercise();
    } finally {
      Object.defineProperty(state, "maxCaptures", saved);
    }
    assert.equal(stderr.mock.callCount(), 0);
  }));
it("still persists when dedup lookup fails", (t) =>
  recording(t, async (sink) => {
    configure({ dedup: true });
    const has = Set.prototype.has;
    const mock = t.mock.method(Set.prototype, "has", function (this: Set<unknown>, key: unknown) {
      if (typeof key === "string" && key.startsWith("test:")) fault();
      return has.call(this, key);
    });
    try {
      capture.agentSession(options, () => 1);
      await capture.agentSession(options, async () => 1);
    } finally {
      mock.mock.restore();
    }
    assert.equal(sink.captures.length, 2);
  }));
it("preserves the host failure and sibling results in a parallel run", (t) =>
  recording(t, async (sink) => {
    const run = capture.tool("call", async (fail: boolean) => {
      if (fail) throw hostError;
      return 3;
    });
    await assert.rejects(
      capture.agentSession(options, () => Promise.all([run(true), run(false)])),
      (e) => e === hostError,
    );
    const events = sink.captures[0]?.trace.events ?? [];
    const results = events.filter((e) => e.type === "tool_result");
    assert.deepEqual(
      results.map((x) => x.error),
      ["TypeError", null],
    );
    assert.equal(results[1]?.result, 3);
    const error = events.at(-1);
    assert.ok(error?.type === "error");
    assert.equal(error.message, "TypeError");
    const arbitrary = Symbol("interrupted");
    assert.throws(
      () =>
        capture.agentSession(options, () => {
          throw arbitrary;
        }),
      (e) => e === arbitrary,
    );
    assert.equal(sink.captures.length, 2);
  }));
it("isolates 100 concurrent runs with independently ordered spans", (t) =>
  recording(t, async (sink) => {
    const work = capture.tool("call", async (n: number) => {
      await Promise.resolve();
      recordModelCall({ ...model, modelId: String(n) });
      return n;
    });
    await Promise.all(
      Array.from({ length: 100 }, (_, n) =>
        capture.agentSession({ ...options, tools: [{ name: String(n) }] }, async () => {
          const tree = currentTree();
          assert.ok(tree);
          await Promise.all([work(n), work(n)]);
          const orders = tree.spans.flatMap((s) => [s.startOrder, s.endOrder]);
          assert.equal(new Set(orders).size, 8);
        }),
      ),
    );
    assert.equal(sink.captures.length, 100);
    assert.equal(new Set(sink.captures.map((e) => e.capture_id)).size, 100);
    for (const e of sink.captures) {
      const events = e.trace.events;
      assert.equal(events.length, 6);
      const calls = events.filter((x) => x.type === "model_call");
      assert.equal(calls.length, 2);
      for (const m of calls) assert.deepEqual(m.tools_offered, [calls[0]?.model_id]);
    }
  }));
