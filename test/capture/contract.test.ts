import assert from "node:assert/strict";
import { it } from "node:test";
import { capture } from "../../src/capture/api.js";
import { recordModelCall } from "../../src/capture/model.js";
import { configure } from "../../src/config.js";
import { withSeams } from "../../src/seams.js";
import { recording } from "./setup.js";

// Compile-only assertions. The signatures apply before the runtime gate is consulted.
function invalidSignatures() {
  const missing = { suite: "test", redact: false };
  // @ts-expect-error tools is a required choice
  capture.agent(missing, () => 1);
  // @ts-expect-error tools is a required choice
  capture.agentSession(missing, () => 1);
  // @ts-expect-error async sessions share the same contract
  capture.agentSession(missing, async () => 1);
  // @ts-expect-error explicit sessions require tools too
  capture.startSession(missing);
  // @ts-expect-error choose null for inheritance
  recordModelCall({ modelId: "m" });
  // @ts-expect-error choose null for inheritance
  capture.modelCall({ modelId: "m" }, () => 1);
  // @ts-expect-error redaction belongs to each capture
  configure({ redact: true });
}
it("requires tools at compile time and logs missing JS choices without guessing", (t) =>
  recording(t, (sink) => {
    assert.equal(typeof invalidSignatures, "function");
    const logs: string[] = [];
    withSeams({ logger: { debug: (m) => logs.push(m), warning: assert.fail } }, () => {
      const missing = JSON.parse('{"suite":"test","redact":false}');
      capture.agentSession(missing, () => recordModelCall({ modelId: "m", tools: null }));
    });
    assert.ok(logs.length);
    const event = sink.captures[0]?.trace.events[0];
    assert.ok(event?.type === "model_call");
    assert.equal(event.tools_offered, null);
    assert.equal(event.toolset_ref, null);
  }));
