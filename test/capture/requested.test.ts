import assert from "node:assert/strict";
import { it } from "node:test";
import {
  extractRequestedToolCalls as extract,
  normalizeRequestedToolCalls as normalize,
} from "../../src/capture/requested.js";
import { withSeams } from "../../src/seams.js";

it("prefers modern calls to legacy calls and reads class properties", () => {
  class Chat {
    get choices() {
      return [
        {
          message: {
            tool_calls: [{ function: { name: "modern" } }],
            function_call: { name: "legacy" },
          },
        },
      ];
    }
  }
  assert.deepEqual(extract(new Chat()), [{ name: "modern", arguments: {}, call_id: null }]);
  class Gemini {
    candidates = [{ content: { parts: [{ functionCall: { name: "t" } }] } }];
  }
  assert.deepEqual(extract(new Gemini()), [{ name: "t", arguments: {}, call_id: null }]);
  assert.equal(
    extract(
      new Proxy(
        {},
        {
          get() {
            throw new Error();
          },
        },
      ),
    ),
    null,
  );
});
it("snapshots nested arguments and handles cycles", () => {
  const inner = { n: 1 };
  const input: Record<string, unknown> = { inner };
  input.self = input;
  const calls = extract({ content: [{ type: "tool_use", name: "t", input }] });
  inner.n = 2;
  assert.deepEqual(calls, [
    { name: "t", arguments: { inner: { n: 1 }, self: "[Circular]" }, call_id: null },
  ]);
});
it("refuses partial responses and preserves valid items in manual capture", () => {
  for (const bad of [{}, { name: 0 }]) {
    assert.equal(
      extract({
        content: [
          { type: "tool_use", name: "x" },
          { type: "tool_use", ...bad },
        ],
      }),
      null,
    );
    assert.deepEqual(normalize([bad, { name: "x", call_id: "" }]), [
      { name: "x", arguments: {}, call_id: "" },
    ]);
  }
});
it("logs discarded arguments without their content", () => {
  const logs: string[] = [];
  withSeams({ logger: { debug: (m) => logs.push(m), warning: assert.fail } }, () => {
    extract({ output: [{ type: "function_call", name: "x", arguments: "secret" }] });
    normalize("secret");
  });
  assert.equal(logs.length, 2);
  assert.doesNotMatch(logs.join(" "), /secret/);
});
