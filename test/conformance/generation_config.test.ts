import assert from "node:assert/strict";
import { it } from "node:test";
import {
  GENERATION_KEYS,
  sanitizeGenerationConfig as sanitize,
} from "../../src/capture/generation.js";
import { runFamily } from "./harness.js";

runFamily("generation_config", {
  adapters: {
    generation_keys: () => [...GENERATION_KEYS],
    sanitize_generation_config: ({ config }) => sanitize(config),
  },
  nonPortable: {
    object_value_becomes_its_text: ({ config }) =>
      assert.deepEqual(sanitize(config), { response_schema: { text: "<class 'app.Answer'>" } }),
    tuple_becomes_a_list: ({ config }) =>
      assert.deepEqual(sanitize(config), { tool_choice: ["a", "b"] }),
  },
});
it("copies allowed settings, preserves false and zero and ignores inherited properties", () => {
  const inner = { mode: "ANY" };
  const source = {
    temperature: 0,
    parallel_tool_calls: false,
    tool_config: { toJSON: () => ({ inner }) },
    max_tokens: undefined,
  };
  Object.setPrototypeOf(source, { response_schema: "secret" });
  const result = sanitize(source);
  inner.mode = "OTHER";
  assert.deepEqual(result, {
    temperature: 0,
    parallel_tool_calls: false,
    tool_config: { inner: { mode: "ANY" } },
  });
  assert.equal(
    sanitize({
      get temperature() {
        throw new Error();
      },
    }),
    null,
  );
  assert.ok(Object.isFrozen(GENERATION_KEYS));
});
