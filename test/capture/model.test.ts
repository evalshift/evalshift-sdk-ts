import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { it } from "node:test";
import { capture } from "../../src/capture/api.js";
import { type ModelCallRecorder, recordModelCall } from "../../src/capture/model.js";
import { configure } from "../../src/config.js";
import { canonicalHash } from "../../src/json/hash.js";
import { withSeams } from "../../src/seams.js";
import { FileSink } from "../../src/sinks/file.js";
import type { CaptureEnvelope } from "../../src/trace/models.js";
import { temp } from "../temp.js";
import { options, recording } from "./setup.js";

const model = { modelId: "m", tools: null };
const tools = [{ name: "search", input_schema: { type: "object" } }];
const session = { ...options, tools };
function models(e?: CaptureEnvelope) {
  assert.ok(e);
  return e.trace.events.filter((x) => x.type === "model_call");
}
it("takes an atomic snapshot, including requested tools and usage", (t) =>
  recording(t, (sink) => {
    configure({ requireModelCall: true });
    const input = { q: "hello" };
    const requested = [
      false,
      { name: "one", arguments: input, call_id: 5, extra: "x" },
      { name: "two", arguments: "bad" },
    ];
    const run = capture.agent(session, () => {
      recordModelCall({
        ...model,
        input,
        output: input,
        requestedToolCalls: requested,
        inputTokens: 5,
        outputTokens: 7,
        costUsd: 0.02,
        latencyMs: 12,
      });
      input.q = "changed";
    });
    run();
    assert.equal(sink.captures.length, 1);
    const [m] = models(sink.captures[0]);
    assert.ok(m);
    assert.deepEqual(m.input, { q: "hello" });
    assert.deepEqual(m.output, m.input);
    assert.deepEqual(m.tools_offered, ["search"]);
    assert.deepEqual(m.requested_tool_calls, [
      { name: "one", arguments: m.input, call_id: "5" },
      { name: "two", arguments: {}, call_id: null },
    ]);
    assert.deepEqual([m.input_tokens, m.output_tokens, m.cost_usd, m.latency_ms], [5, 7, 0.02, 12]);
    assert.equal(m.metadata.generation_config, undefined);
  }));
it("distinguishes missing, empty and unreadable requested tools", (t) =>
  recording(t, (sink) => {
    capture.agentSession(options, () => {
      for (const requestedToolCalls of [undefined, null, [], [null], "oops", [{ name: "x" }]])
        recordModelCall({ ...model, requestedToolCalls });
      capture.modelCall(model, (c) => c.setRequestedToolCalls(false));
    });
    assert.deepEqual(
      models(sink.captures[0]).map((m) => m.requested_tool_calls),
      [null, null, [], null, null, [{ name: "x", call_id: null, arguments: {} }], null],
    );
  }));
it("records one streaming event, snapshots settings and ignores late writes", (t) =>
  recording(t, async (sink) => {
    let now = 10;
    await withSeams({ now: () => now }, async () => {
      configure({ requireModelCall: true });
      const run = capture.agent(session, async () => {
        const call = await capture.modelCall(
          { ...model, generationConfig: { temperature: 1 } },
          async (c) => {
            c.addText("one");
            c.setRequestedToolCalls([]);
            await Promise.resolve();
            now += 0.125;
            c.addText(" two");
            c.setRequestedToolCalls([{ name: "a" }]);
            c.setUsage({ inputTokens: 3, outputTokens: 4, costUsd: 1 });
            c.setGenerationConfig({ top_p: 0.5, secret: "ignore" });
            return c;
          },
        );
        call.addText("late");
        call.setUsage({ inputTokens: 0 });
      });
      await run();
    });
    assert.equal(sink.captures.length, 1);
    const events = models(sink.captures[0]);
    assert.equal(events.length, 1);
    const m = events[0];
    assert.ok(m);
    assert.deepEqual(m.tools_offered, ["search"]);
    assert.deepEqual(m.metadata.generation_config, { top_p: 0.5 });
    assert.deepEqual(m.requested_tool_calls, [{ name: "a", arguments: {}, call_id: null }]);
    assert.deepEqual(
      [m.output, m.input_tokens, m.output_tokens, m.cost_usd, m.latency_ms],
      ["one two", 3, 4, 1, 125],
    );
    assert.ok(typeof m.metadata.evalshift === "object");
    assert.match(JSON.stringify(m.metadata.evalshift), /"start_ts":10,"end_ts":10.125/);
  }));
it("closes partial streams on throw and rejection and propagates the same error", (t) =>
  recording(t, async (sink) => {
    const error = new Error("interrupted");
    configure({ requireModelCall: true });
    const fail = (call: ModelCallRecorder) => {
      call.addText("partial");
      throw error;
    };
    assert.throws(
      () => capture.agentSession(session, () => capture.modelCall(model, fail)),
      (e) => e === error,
    );
    await assert.rejects(
      capture.agentSession(session, () => capture.modelCall(model, async (c) => fail(c))),
      (e) => e === error,
    );
    assert.equal(sink.captures.length, 2);
    for (const e of sink.captures) {
      assert.deepEqual(
        e.trace.events.map((x) => x.type),
        ["model_call", "error"],
      );
      const [m] = models(e);
      assert.equal(m?.output, "partial");
      assert.equal(m?.input_tokens, 0);
      assert.equal(m?.requested_tool_calls, null);
    }
  }));
it("is inert outside a session without touching options or writing sidecars", (t) =>
  recording(t, async (sink, env) => {
    const unreadable = new Proxy(model, {
      get() {
        throw new Error("inert");
      },
    });
    recordModelCall(unreadable);
    assert.equal(
      await capture.modelCall(unreadable, async (c) => {
        c.setRequestedToolCalls([{ name: "ignored" }]);
        c.setGenerationConfig({ temperature: 1 });
        c.addText("ignored");
        c.setUsage({});
        return 1;
      }),
      1,
    );
    assert.equal(sink.captures.length, 0);
    assert.deepEqual(readdirSync(String(env.EVALSHIFT_DIR)), []);
  }));
it("inherits tools in concurrent sessions, with per-call overrides and no cross-talk", (t) =>
  recording(t, async (sink) => {
    await Promise.all(
      ["a", "b"].map((name) =>
        capture.agentSession({ ...options, tools: [{ name }] }, async () => {
          await Promise.resolve();
          recordModelCall({ ...model, modelId: name });
          recordModelCall({ ...model, tools: [] });
          capture.modelCall({ ...model, tools }, () => 1);
          capture.modelCall(model, () => 2);
        }),
      ),
    );
    assert.equal(sink.captures.length, 2);
    for (const e of sink.captures) {
      const calls = models(e);
      const name = calls[0]?.model_id;
      assert.deepEqual(
        calls.map((x) => x.tools_offered),
        [[name], [], ["search"], [name]],
      );
      for (const call of calls) assert.match(String(call.toolset_ref), /^sha256:[a-f0-9]{64}$/);
    }
  }));
it("writes sidecars beside captures even when retention wraps the sink", (t) =>
  recording(t, (sink, env) => {
    capture.agentSession(options, () => recordModelCall(model));
    const [empty] = models(sink.captures[0]);
    assert.deepEqual(empty?.tools_offered, []);
    const root = String(env.EVALSHIFT_DIR);
    assert.equal(readdirSync(join(root, "toolsets")).length, 1);
    for (const dedup of [false, true]) {
      const base = temp(t);
      configure({ sink: new FileSink({ base }), dedup });
      capture.agentSession(session, () => recordModelCall(model));
      const dir = join(base, "captures", "test");
      const e = JSON.parse(readFileSync(join(dir, String(readdirSync(dir)[0])), "utf8"));
      const ref = String(models(e)[0]?.toolset_ref);
      const payload = JSON.parse(
        readFileSync(join(base, "toolsets", `${ref.slice(7)}.json`), "utf8"),
      );
      assert.equal(payload.fingerprint, ref);
      assert.equal(payload.tools[0].name, "search");
    }
    assert.equal(readdirSync(join(root, "toolsets")).length, 1);
  }));
it("keeps offered names when a sidecar write fails", (t) =>
  recording(t, (sink, env) => {
    writeFileSync(join(String(env.EVALSHIFT_DIR), "toolsets"), "blocked");
    capture.agentSession(session, () => recordModelCall(model));
    const [m] = models(sink.captures[0]);
    assert.deepEqual(m?.tools_offered, ["search"]);
    assert.equal(m?.toolset_ref, null);
  }));
it("does not fall back on malformed overrides or log their contents", (t) =>
  recording(t, (sink) => {
    const logs: string[] = [];
    const fault = {
      get input_schema() {
        throw new Error("sensitive");
      },
      name: "bad",
    };
    withSeams({ logger: { debug: (m) => logs.push(m), warning: assert.fail } }, () => {
      capture.agentSession(session, () => {
        for (const value of [undefined, {}, "sensitive", [...tools, {}], [fault]]) {
          recordModelCall({ ...model, tools: value });
          capture.modelCall({ ...model, tools: value }, () => 1);
        }
      });
      capture.agentSession({ ...options, tools: [fault] }, () => recordModelCall(model));
    });
    for (const e of sink.captures)
      for (const m of models(e)) {
        assert.equal(m.tools_offered, null);
        assert.equal(m.toolset_ref, null);
      }
    assert.equal(models(sink.captures[0]).length, 10);
    assert.match(logs.join(" "), /length 2/);
    assert.doesNotMatch(logs.join(" "), /sensitive/);
  }));
it("allow-lists replay settings and survives non-JSON values", (t) =>
  recording(t, (sink) => {
    const cyclic: Record<string, unknown> = {};
    cyclic.self = cyclic;
    const config = {
      temperature: 0,
      tool_choice: "auto",
      parallel_tool_calls: false,
      tool_config: { list: [1, 2] },
      response_schema: cyclic,
      max_tokens: 5n,
      other: "ignored",
    };
    capture.agentSession(session, () => {
      recordModelCall({ ...model, generationConfig: config });
      capture.modelCall({ ...model, generationConfig: config }, () => 1);
      capture.modelCall(model, (c) => c.setGenerationConfig(config));
      recordModelCall({ ...model, generationConfig: { other: "ignored" } });
      recordModelCall({ ...model, generationConfig: JSON.parse("1") });
    });
    const settings = models(sink.captures[0]).map((x) => x.metadata.generation_config);
    const expected = {
      temperature: 0,
      tool_choice: "auto",
      parallel_tool_calls: false,
      tool_config: { list: [1, 2] },
      response_schema: { self: "[Circular]" },
      max_tokens: "5",
    };
    assert.deepEqual(settings, [expected, expected, expected, undefined, undefined]);
  }));
it("masks payload and requested arguments before hashing, preserving tool and config names", (t) =>
  recording(t, async (sink) => {
    const email = "user@example.com";
    const payload = { email };
    const requested = [{ name: "ask", arguments: payload }];
    const run = capture.tool("send", (data: typeof payload) => data.email);
    const work = () => {
      run(payload);
      recordModelCall({
        ...model,
        input: email,
        output: email,
        requestedToolCalls: requested,
        generationConfig: { tool_choice: email },
      });
      capture.modelCall(model, (c) => {
        c.setRequestedToolCalls(requested);
        c.addText(email);
      });
    };
    const mask = { ...options, redact: true, tools: [{ name: email }] };
    capture.agent(mask, work)();
    capture.agentSession(mask, work);
    await capture.agentSession(mask, async () => work());
    for (const e of sink.flush()) {
      const [a, b] = e.trace.events;
      assert.ok(a?.type === "tool_call" && b?.type === "tool_result");
      assert.deepEqual(a.arguments, { email: "[REDACTED_EMAIL]" });
      assert.equal(b.result, "[REDACTED_EMAIL]");
      assert.match(JSON.stringify(b.metadata), new RegExp(canonicalHash(a.arguments)));
      const calls = models(e);
      for (const m of calls) {
        assert.deepEqual(m.tools_offered, [email]);
        assert.equal(m.output, "[REDACTED_EMAIL]");
        assert.deepEqual(m.requested_tool_calls, [
          { name: "ask", arguments: a.arguments, call_id: null },
        ]);
      }
      assert.deepEqual(calls[0]?.metadata.generation_config, { tool_choice: email });
    }
    capture.agentSession(options, work);
    assert.equal(models(sink.flush()[0])[0]?.output, email);
    assert.equal(
      capture.agentSession(
        {
          ...options,
          redact: () => {
            throw new Error();
          },
        },
        () => {
          work();
          return 5;
        },
      ),
      5,
    );
    assert.equal(sink.captures.length, 0);
  }));
it("preserves model calls and logs a failed session or call fingerprint", (t) =>
  recording(t, (sink) => {
    const logs: string[] = [];
    const proto = Object.getPrototypeOf(createHash("sha256"));
    const digest = t.mock.method(proto, "digest", () => {
      throw new Error("sensitive");
    });
    withSeams({ logger: { debug: (m) => logs.push(m), warning: assert.fail } }, () => {
      capture.agentSession(session, () => {
        recordModelCall(model);
        recordModelCall({ ...model, tools });
        capture.modelCall({ ...model, tools }, () => 1);
        digest.mock.restore();
      });
    });
    const events = models(sink.captures[0]);
    assert.equal(events.length, 3);
    for (const m of events) {
      assert.equal(m.tools_offered, null);
      assert.equal(m.toolset_ref, null);
    }
    assert.equal(logs.length, 3);
    assert.doesNotMatch(logs.join(" "), /sensitive/);
  }));
