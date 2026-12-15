import assert from "node:assert/strict";
import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { it } from "node:test";
import { capture, configure, FileSink, flushCaptures, recordModelCall } from "../src/index.js";
import { MemorySink, resetConfig, withCaptureDir, withSeams } from "../src/testing/index.js";

const options = { suite: "test", tools: [], redact: false };
it("enables disk capture and cleans up on success, throw or rejection", async () => {
  const paths: string[] = [];
  const error = new Error("host");
  function run(base: string) {
    paths.push(base);
    capture.agentSession(options, () => recordModelCall({ modelId: "m", tools: null }));
    assert.equal(readdirSync(join(base, "captures", "test")).length, 1);
    assert.equal(readdirSync(join(base, "toolsets")).length, 1);
    return 1;
  }
  assert.equal(withCaptureDir(run), 1);
  assert.throws(
    () =>
      withCaptureDir((base) => {
        run(base);
        throw error;
      }),
    (e) => e === error,
  );
  await assert.rejects(
    withCaptureDir(async (base) => {
      await Promise.resolve();
      run(base);
      throw error;
    }),
    (e) => e === error,
  );
  for (const path of paths) assert.equal(existsSync(path), false);
});
it("isolates nested and concurrent configuration and dedup without touching process.env", async () => {
  const before = process.env.EVALSHIFT_DIR;
  await withCaptureDir(async () => {
    const sink = new MemorySink();
    configure({ sink });
    const run = capture.agent(options, () => 1);
    run();
    const dirs = await Promise.all(
      Array.from({ length: 5 }, () =>
        withCaptureDir(async (base) => {
          await Promise.resolve();
          assert.equal(process.env.EVALSHIFT_DIR, before);
          resetConfig();
          run();
          run();
          assert.equal(readdirSync(join(base, "captures", "test")).length, 1);
          assert.equal(await flushCaptures(), true);
          return base;
        }),
      ),
    );
    for (const dir of dirs) assert.equal(existsSync(dir), false);
    run();
    assert.equal(await flushCaptures(0), true);
    assert.equal(sink.captures.length, 1);
    resetConfig();
    configure({ sink: new FileSink() });
    assert.equal(await flushCaptures(), true);
  });
});
it("restores a disabled environment after a test", () =>
  withSeams({ env: () => ({}) }, () => {
    resetConfig();
    const sink = new MemorySink();
    configure({ sink });
    withCaptureDir(() => capture.agentSession(options, () => 1));
    capture.agentSession(options, () => 2);
    assert.deepEqual(sink.flush(), []);
    resetConfig();
  }));
it("collects multiple steps across explicit session runs and records an end error once", async () => {
  await withCaptureDir(async () => {
    const sink = new MemorySink();
    configure({ sink });
    const session = capture.startSession({ ...options, tools: [{ name: "search" }] });
    const record = () => recordModelCall({ modelId: "provider", tools: null });
    const run = capture.tool("search", async () => {
      await Promise.resolve();
      record();
    });
    await session.run(run);
    record();
    session.run(record);
    assert.equal(sink.captures.length, 0);
    session.end(new Error("cancelled"));
    session.run(record);
    session.end();
    assert.equal(sink.captures.length, 1);
    const events = sink.captures[0]?.trace.events ?? [];
    assert.deepEqual(
      events.map((x) => x.type),
      ["tool_call", "model_call", "tool_result", "model_call", "error"],
    );
    const [call, child, , root, error] = events;
    assert.ok(
      call?.type === "tool_call" &&
        child?.type === "model_call" &&
        root?.type === "model_call" &&
        error?.type === "error",
    );
    assert.deepEqual(child.tools_offered, ["search"]);
    assert.equal(error.message, "cancelled");
    assert.equal(child.metadata.evalshift.parent_call_id, call.call_id);
    assert.equal(Object.hasOwn(root.metadata.evalshift, "parent_call_id"), false);
  });
});
