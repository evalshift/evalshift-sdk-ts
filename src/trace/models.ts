import type { Identity } from "../capture/identity.js";
import type { Fields } from "../capture/span.js";
import type { JsonValue } from "../json/canonical.js";

interface EventBase {
  sequence_index: number;
  timestamp: string;
  metadata: Fields & { evalshift: Fields };
}
export type TraceEvent = EventBase &
  (
    | {
        type: "tool_call";
        name: string;
        arguments: JsonValue;
        call_id: string;
        parent_call_id: string | null;
      }
    | { type: "tool_result"; name: string; call_id: string; result: JsonValue; error: JsonValue }
    | {
        type: "model_call";
        model_id: string;
        input: JsonValue;
        output: JsonValue;
        input_tokens: number;
        output_tokens: number;
        cost_usd: number;
        latency_ms: number;
        toolset_ref: JsonValue;
        tools_offered: JsonValue;
        requested_tool_calls: JsonValue;
      }
    | { type: "retrieval"; source: string; query: string; documents: JsonValue }
    | { type: "guardrail"; name: string; verdict: string; reason: JsonValue }
    | { type: "final_output"; text: string }
    | { type: "error"; message: string; category: JsonValue }
  );
export interface CaptureEnvelope extends Identity {
  schema_version: string;
  capture_id: string;
  suite: string;
  input_hash: string;
  code_version: string;
  created_at: string;
  trace: {
    run_id: string;
    prompt_id: string;
    example_id: string;
    role: string;
    events: TraceEvent[];
  };
}
