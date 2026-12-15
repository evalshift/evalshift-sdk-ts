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
