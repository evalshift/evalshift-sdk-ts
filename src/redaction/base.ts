export type Redactor = (value: unknown) => unknown;
export type RedactSetting = boolean | Redactor;

export const REDACTABLE_FIELDS: Readonly<Record<string, readonly string[]>> = {
  tool: ["arguments", "result", "error"],
  model_call: ["input", "output", "requested_tool_calls"],
  retrieval: ["query", "documents"],
  guardrail: ["reason"],
  final_output: ["text"],
  error: ["message"],
};

import type { SpanTree } from "../capture/span.js";
import { toJsonValue } from "../json/coerce.js";

/** Redaction failures must abort persistence. Never retry with the unmasked tree. */
export function redactTree(tree: SpanTree, redact: Redactor): void {
  for (const span of tree)
    for (const key of REDACTABLE_FIELDS[span.kind] ?? []) {
      if (Object.hasOwn(span.data, key)) span.data[key] = toJsonValue(redact(span.data[key]));
    }
}
