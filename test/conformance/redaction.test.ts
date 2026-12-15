import assert from "node:assert/strict";
import { REDACTABLE_FIELDS } from "../../src/redaction/base.js";
import { defaultRedactor } from "../../src/redaction/defaults.js";
import { resolveRedactor } from "../../src/redaction/resolve.js";
import { runFamily } from "./harness.js";

runFamily("redaction", {
  adapters: {
    default_redactor: ({ value }) => defaultRedactor(value),
    redactable_fields: () => REDACTABLE_FIELDS,
    resolve_redactor_kind: ({ redact }) => {
      const result = resolveRedactor(redact);
      return result === null ? "none" : result === defaultRedactor ? "default" : "custom";
    },
  },
  nonPortable: {
    mask_tuple: ({ value }) => assert.deepEqual(defaultRedactor(value), ["[REDACTED_EMAIL]", 1]),
  },
});
