import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { capture, recordModelCall } from "evalshift-sdk";
import { withCaptureDir } from "evalshift-sdk/testing";
import fc from "fast-check";
import { SpanTree } from "../dist/esm/capture/span.js";
import { fingerprintTools, normalizeTools } from "../dist/esm/capture/toolset.js";
import { canonicalJson } from "../dist/esm/json/canonical.js";
import { canonicalHash } from "../dist/esm/json/hash.js";
import { buildCapture } from "../dist/esm/trace/serialize.js";

// One long-lived interpreter keeps shrinking practical. Requests are strictly sequential.
const worker = spawn("python", ["-u", "conformance-py/reference.py"], {
  stdio: ["pipe", "pipe", "inherit"],
});
const replies = createInterface({ input: worker.stdout })[Symbol.asyncIterator]();
async function compare(payload) {
  worker.stdin.write(`${JSON.stringify(payload)}\n`);
  const { done, value } = await replies.next();
  assert.ok(!done, "Python reference stopped");
  const response = JSON.parse(value);
  assert.equal(response.error, undefined, response.error);
  if (payload.actual)
    assert.deepEqual(JSON.parse(JSON.stringify(payload.actual)), response.expected);
}

const kinds = ["model_call", "tool", "retrieval", "guardrail", "final_output", "error"];
const json = fc.jsonValue({ maxDepth: 4 });
const tool = fc.record({
  name: fc.constantFrom("search", "lookup", "天气", "🚀"),
  description: fc.string(),
  input_schema: fc.dictionary(fc.string(), json),
  strict: fc.boolean(),
});
const steps = fc.array(
  fc.record({
    kind: fc.constantFrom(...kinds),
    start: fc.integer({ min: 0, max: 10 }),
    duration: fc.nat(12),
    nested: fc.boolean(),
    payload: json,
  }),
  { maxLength: 10 },
);
function operations(spans) {
  const ops = [];
  let parent = null;
  for (const [i, { kind, start, duration, nested, payload }] of spans.entries()) {
    const id = `span_${i}`;
    const data = {
      model_call: { model_id: "model", input: payload },
      tool: { name: "search", arguments: { query: payload } },
      retrieval: { source: "docs", documents: [{ value: payload }] },
      guardrail: { name: "guard", verdict: "pass" },
      final_output: { text: "answer" },
      error: { message: "interrupted" },
    }[kind];
    const update =
      kind === "tool" ? { result: payload } : kind === "model_call" ? { output: payload } : {};
    ops.push({ op: "open", kind, id, ts: start / 1000, data, parent: nested ? parent : null });
    ops.push({ op: "close", id, ts: (start + duration) / 1000, update });
    if (kind === "tool") parent = id;
  }
  // Deliberate ties, nested and overlapping spans. Keep a span's open ahead of its close.
  return ops.sort((a, b) => a.ts - b.ts);
}
async function check(value, raw, spans, allKinds = false) {
  const ops = operations(spans);
  const tree = new SpanTree();
  const open = new Map();
  for (const op of ops) {
    if (op.op === "open") open.set(op.id, tree.open(op.kind, op.id, op.ts, op.data, op.parent));
    else tree.close(open.get(op.id), op.ts, op.update);
  }
  const tools = normalizeTools(raw);
  assert.ok(tools);
  const envelope = buildCapture(tree, {
    suite: "parity",
    agentInput: value,
    captureId: "cap_test",
    createdAt: "2026-06-16T12:00:00+00:00",
  });
  const actual = {
    text: canonicalJson(value),
    hash: canonicalHash(value),
    tools,
    fingerprint: fingerprintTools(tools),
    envelope,
  };
  await compare({ value, raw, ops, actual, allKinds });
}
try {
  await withCaptureDir(async (base) => {
    const opts = { suite: "parity", tools: [{ name: "search" }], redact: true };
    capture.agent(opts, () =>
      recordModelCall({
        modelId: "provider",
        tools: null,
        requestedToolCalls: [{ name: "search", arguments: { q: "weather" } }],
      }),
    )();
    capture.agentSession({ ...opts, conversationId: "thread", turnIndex: 1 }, () =>
      recordModelCall({ modelId: "provider", tools: null }),
    );
    assert.throws(
      () =>
        capture.agentSession({ ...opts, agentInput: "error" }, () => {
          throw new Error("failed");
        }),
      /failed/,
    );
    const root = join(base, "captures", "parity");
    const captures = readdirSync(root, { recursive: true })
      .filter((path) => path.endsWith(".json"))
      .map((path) => JSON.parse(readFileSync(join(root, path), "utf8")));
    assert.equal(captures.length, 3);
    await compare({ captures });
  });
  await check(
    null,
    [],
    kinds.map((kind, start) => ({ kind, start, duration: 1, nested: false, payload: "test" })),
    true,
  );
  const seed = Number(process.env.FC_SEED ?? 760021);
  const numRuns = Number(process.env.FC_RUNS ?? 150);
  if (!Number.isSafeInteger(seed) || !Number.isSafeInteger(numRuns) || numRuns < 1)
    throw new Error("Invalid seed or run count");
  await fc.assert(fc.asyncProperty(json, fc.array(tool, { maxLength: 5 }), steps, check), {
    seed,
    numRuns,
  });
  console.log(
    `Matched Python for ${numRuns} generated cases (seed ${seed}) and validated CLI models`,
  );
} finally {
  worker.stdin.end();
  await replies.return();
}
