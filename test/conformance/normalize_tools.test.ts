import assert from "node:assert/strict";
import { normalizeTools } from "../../src/capture/toolset.js";
import { runFamily } from "./harness.js";

const schema = { type: "object", properties: { date: { type: "string" } }, required: ["date"] };
runFamily("normalize_tools", {
  adapters: { normalize_tools: ({ raw }) => normalizeTools(raw) },
  nonPortable: {
    tuple_of_tools: ({ raw }) =>
      assert.deepEqual(normalizeTools(raw), [
        { name: "get_schedule", description: "Look up.", input_schema: schema },
        { name: "add_task", description: "Add a task.", input_schema: schema },
      ]),
    gemini_declarations_as_a_plain_object: ({ raw }) =>
      assert.deepEqual(normalizeTools(raw), [{ name: "t", description: "d", input_schema: {} }]),
  },
});
