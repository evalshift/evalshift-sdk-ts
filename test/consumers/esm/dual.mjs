import assert from "node:assert/strict";
import { createRequire } from "node:module";
import * as esm from "evalshift-sdk";
import { withCaptureDir } from "evalshift-sdk/testing";

const cjs = createRequire(import.meta.url)("evalshift-sdk");
for (const [owner, recorder] of [
  [esm, cjs],
  [cjs, esm],
]) {
  await withCaptureDir(async () => {
    const sink = new recorder.MemorySink();
    recorder.configure({ sink });
    const session = owner.capture.startSession({
      suite: "dual",
      tools: [{ name: "weather" }],
      redact: true,
    });
    await session.run(async () => {
      await Promise.resolve();
      recorder.recordModelCall({ modelId: "provider", tools: null, input: "user@example.com" });
    });
    session.end();
    assert.equal(sink.captures.length, 1);
    const events = sink.captures[0].trace.events;
    assert.equal(events.length, 1);
    assert.equal(events[0].type, "model_call");
    assert.equal(events[0].input, "[REDACTED_EMAIL]");
    assert.deepEqual(events[0].tools_offered, ["weather"]);
  });
}
