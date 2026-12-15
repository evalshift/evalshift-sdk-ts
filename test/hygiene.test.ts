import assert from "node:assert/strict";
import { readdirSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { it } from "node:test";
import { SpanTree } from "../src/capture/span.js";
import { activeSink, configure, resetConfig, shouldCaptureNow } from "../src/config.js";
import { isDuplicate, markSeen } from "../src/hygiene/dedup.js";
import { evict } from "../src/hygiene/gc.js";
import { shouldCapture } from "../src/hygiene/sample.js";
import { withSeams } from "../src/seams.js";
import { FileSink } from "../src/sinks/file.js";
import { HygieneSink } from "../src/sinks/hygiene.js";
import { MemorySink } from "../src/sinks/memory.js";
import { buildCapture } from "../src/trace/serialize.js";
import { temp } from "./temp.js";

const make = (value = 1) => buildCapture(new SpanTree(), { suite: "support", agentInput: value });
it("keys marks by suite and hash, resetting on resetConfig", async () => {
  await Promise.all(
    Array.from({ length: 100 }, async (_, i) => {
      await Promise.resolve();
      markSeen("s", String(i));
    }),
  );
  for (let i = 0; i < 100; i++) assert.ok(isDuplicate("s", String(i)));
  assert.equal(isDuplicate("x", "0"), false);
  withSeams({ env: () => ({}) }, resetConfig);
  assert.equal(isDuplicate("s", "0"), false);
});
it("wraps only for enabled hygiene, deduplicates standalone inputs, preserves separate turns", () => {
  withSeams({ env: () => ({}) }, () => {
    resetConfig();
    const defaults = activeSink();
    assert.ok(defaults instanceof HygieneSink && defaults.wrapped instanceof FileSink);
    const sink = new MemorySink();
    configure({ sink });
    assert.ok(activeSink() instanceof HygieneSink);
    const e = make();
    activeSink().write(e);
    activeSink().write(e);
    activeSink().write(make(2));
    for (const turn_index of [0, 1])
      activeSink().write(
        buildCapture(new SpanTree(), {
          suite: "support",
          agentInput: 1,
          conversation_id: "c",
          turn_index,
        }),
      );
    assert.equal(sink.captures.length, 4);
    configure({ dedup: false, maxCaptures: null, sampleRate: 0 });
    assert.equal(activeSink(), sink);
    activeSink().write(e);
    activeSink().write(e);
    assert.equal(sink.captures.length, 6);
    configure({ captureTtl: 1 });
    assert.ok(activeSink() instanceof HygieneSink);
    configure({ captureTtl: null, maxCaptures: 1 });
    assert.ok(activeSink() instanceof HygieneSink);
    configure({ maxCaptures: null, dedup: true });
    assert.ok(activeSink() instanceof HygieneSink);
    resetConfig();
    configure({ dedup: false, maxCaptures: null });
    assert.ok(activeSink() instanceof FileSink);
  });
});
it("keeps writes despite dedup or GC errors and never follows conversation links", (t) => {
  const root = temp(t),
    outside = temp(t),
    e = make();
  let writes = 0;
  const wrapper = new HygieneSink(
    {
      write() {
        writes++;
        return "file";
      },
      suiteDir() {
        throw new Error();
      },
    },
    { dedup: true, maxCaptures: 1, captureTtl: 0 },
  );
  wrapper.write({
    ...e,
    get input_hash(): string {
      throw new Error();
    },
  });
  assert.equal(writes, 1);
  writeFileSync(join(outside, "cap.json"), "{}");
  symlinkSync(outside, join(root, "conv_1234567890abcdef"), "dir");
  assert.deepEqual(evict(root, 0, null, 0), []);
  assert.deepEqual(readdirSync(outside), ["cap.json"]);
  assert.deepEqual(evict(join(root, "missing"), 0, null, 0), []);
});
it("applies count across the suite without touching sidecars", (t) => {
  const base = temp(t),
    sink = new HygieneSink(new FileSink(base), { dedup: false, maxCaptures: 1, captureTtl: null });
  const e = make();
  sink.write({ ...e, conversation_id: "c" });
  sink.write({ ...make(2), conversation_id: "d" });
  assert.equal(readdirSync(join(base, "captures", "support")).length, 1);
});
it("uses a keyed draw or falls back to capturing on a random source failure", () => {
  function fail(): never {
    throw new Error();
  }
  withSeams({ env: () => ({}), random: fail }, () => {
    resetConfig();
    configure({ sampleRate: 0.5 });
    assert.equal(shouldCaptureNow(), true);
    assert.equal(shouldCaptureNow("c"), shouldCapture(0.5, "c", fail));
    configure({ sampleRate: 0 });
    assert.equal(shouldCaptureNow(), false);
  });
});

import { unlinkSync } from "node:fs";

it("continues after an individual unlink fails", (t) => {
  const root = temp(t);
  const a = join(root, "a.json"),
    b = join(root, "b.json");
  writeFileSync(a, "{}");
  writeFileSync(b, "{}");
  const removed = evict(root, 0, null, 0, (path) => {
    if (path === a) throw new Error();
    unlinkSync(path);
  });
  assert.deepEqual(removed, [b]);
  assert.deepEqual(readdirSync(root), ["a.json"]);
});
