import assert from "node:assert/strict";
import {
  extractRequestedToolCalls as extract,
  normalizeRequestedToolCalls as normalize,
} from "../../src/capture/requested.js";
import { runFamily } from "./harness.js";

const item = { name: "t", arguments: {}, call_id: "call_1" };
runFamily("requested_tool_calls", {
  adapters: {
    extract_requested_tool_calls: ({ response }) => extract(response),
    normalize_requested_tool_calls: ({ value }) => normalize(value),
  },
  nonPortable: {
    extract_chat_arguments_nan: ({ response }) => assert.deepEqual(extract(response), [item]),
    extract_chat_arguments_big_integer: ({ response }) =>
      assert.deepEqual(extract(response), [
        { ...item, arguments: { id: Number("12345678901234567890") } },
      ]),
    normalize_call_id_true_becomes_text: ({ value }) =>
      assert.deepEqual(normalize(value), [{ ...item, call_id: "true" }]),
    normalize_tuple: ({ value }) =>
      assert.deepEqual(normalize(value), [{ ...item, call_id: null }]),
  },
});
