import assert from "node:assert/strict";
import {
  mkdirSync,
  readdirSync,
  readFileSync,
  statSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { join, sep } from "node:path";
import { it } from "node:test";
import { SpanTree } from "../../src/capture/span.js";
import { fingerprintTools } from "../../src/capture/toolset.js";
import { withSeams } from "../../src/seams.js";
import { FileSink } from "../../src/sinks/file.js";
import { conversationDir, writingFlat } from "../../src/sinks/layout.js";
import { MemorySink } from "../../src/sinks/memory.js";
import { writeToolset } from "../../src/sinks/toolset.js";
import { buildCapture } from "../../src/trace/serialize.js";
import { loadFamily } from "../conformance/harness.js";
import { temp } from "../temp.js";

const capture = () =>
  buildCapture(new SpanTree(), { suite: "support", agentInput: {}, captureId: "cap_test" });
it("writes atomically under the chosen base and scopes flat layout", (t) => {
  const dir = temp(t);
  const e = { ...capture(), conversation_id: "../abc" };
  const sink = new FileSink();
  withSeams({ env: () => ({ EVALSHIFT_DIR: dir }) }, () => {
    const base = join(dir, "captures", "support");
    assert.equal(
      writingFlat(() => sink.write(e)),
      join(base, "cap_test.json"),
    );
    const path = sink.write(e);
    assert.ok(path);
    assert.equal(path, join(base, conversationDir("../abc"), "cap_test.json"));
    assert.deepEqual(JSON.parse(readFileSync(path, "utf8")), e);
    assert.equal(new FileSink({ base: dir, layout: "flat" }).write(e), join(base, "cap_test.json"));
    assert.equal(
      new FileSink(join(dir, "other")).write(capture()),
      join(dir, "other", "captures", "support", "cap_test.json"),
    );
  });
});
it("contains hostile paths and rejects symlinks, NULs and invalid ids", (t) => {
  const root = temp(t),
    dir = join(root, "base"),
    sink = new FileSink(dir);
  for (const suite of ["..", "../../outside", "/tmp/evil", "..\\foo"]) {
    assert.ok(sink.write({ ...capture(), suite })?.startsWith(join(dir, "captures") + sep));
  }
  assert.equal(sink.write({ ...capture(), suite: "a\0b" }), null);
  assert.equal(sink.write({ ...capture(), capture_id: "../evil" }), null);
  symlinkSync(root, join(dir, "captures", "escape"), "dir");
  assert.equal(sink.write({ ...capture(), suite: "escape" }), null);
  assert.deepEqual(readdirSync(root), ["base"]);
});
it("drops failed writes and removes temporary files", (t) => {
  const base = temp(t);
  const sink = new FileSink(base);
  mkdirSync(join(base, "captures", "support", "cap_test.json"), { recursive: true });
  assert.equal(sink.write(capture()), null);
  assert.deepEqual(readdirSync(join(base, "captures", "support")), ["cap_test.json"]);
  writeFileSync(join(base, "toolsets"), "blocked");
  assert.equal(writeToolset(base, [], fingerprintTools([])), null);
});
it("returns a non-draining view and drains memory in write order", () => {
  const mem = new MemorySink(),
    a = capture(),
    b = capture();
  mem.write(a);
  const first = mem.captures;
  mem.write(b);
  assert.deepEqual(first, [a]);
  assert.deepEqual(mem.flush(), [a, b]);
  assert.deepEqual(mem.captures, []);
});
it("writes each pinned sidecar only once", (t) => {
  const base = temp(t);
  for (const c of loadFamily("fingerprints").cases.filter((c) =>
    ["empty", "three_tools"].includes(c.id),
  )) {
    const tools = JSON.parse(String(c.args.tools_json));
    const fingerprint = fingerprintTools(tools);
    assert.equal(writeToolset(base, tools, fingerprint), c.expect);
    const file = join(base, "toolsets", fingerprint.slice(7) + ".json");
    const before = statSync(file);
    assert.deepEqual(JSON.parse(readFileSync(file, "utf8")), {
      schema_version: "1.0.0",
      fingerprint,
      tools,
    });
    assert.equal(before.mode & 0o777, 0o644);
    assert.equal(writeToolset(base, tools, fingerprint), fingerprint);
    assert.equal(statSync(file).ino, before.ino);
  }
});

import { once } from "node:events";
import { Worker } from "node:worker_threads";

it("concurrent workers converge on one complete sidecar", async (t) => {
  const base = temp(t);
  const fingerprint = fingerprintTools([]);
  const url = new URL("../../src/sinks/toolset.js", import.meta.url).href;
  const results = await Promise.all(
    Array.from({ length: 4 }, async () => {
      const worker = new Worker(
        `const {parentPort,workerData}=require("node:worker_threads");
      import(workerData.url).then(({writeToolset})=>parentPort.postMessage(writeToolset(workerData.base,[],workerData.fingerprint)))`,
        { eval: true, workerData: { url, base, fingerprint } },
      );
      return once(worker, "message");
    }),
  );
  assert.deepEqual(results, Array(4).fill([fingerprint]));
  const file = fingerprint.slice(7) + ".json";
  assert.deepEqual(readdirSync(join(base, "toolsets")), [file]);
  assert.equal(
    JSON.parse(readFileSync(join(base, "toolsets", file), "utf8")).fingerprint,
    fingerprint,
  );
});
