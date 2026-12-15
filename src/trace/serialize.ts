import type { Identity } from "../capture/identity.js";
import type { Fields, Span, SpanTree } from "../capture/span.js";
import type { JsonValue } from "../json/canonical.js";
import { canonicalHash } from "../json/hash.js";
import { type Redactor, redactTree } from "../redaction/base.js";
import { seams } from "../seams.js";
import type { CaptureEnvelope, TraceEvent } from "./models.js";
import { SCHEMA_VERSION } from "./schema.js";
import { isoTimestamp, latencyMs } from "./timestamps.js";

interface Point {
  span: Span;
  ts: number;
  order: number;
  result: boolean;
}
function event({ span, ts, result }: Point, sequence_index: number): TraceEvent {
  const { data: d, id, parent, start, end } = span;
  const block: Fields = { span_id: id, start_ts: start, end_ts: end };
  if (parent !== null) block.parent_call_id = parent;
  const metadata = { ...span.metadata, evalshift: block };
  const at = { sequence_index, timestamp: isoTimestamp(ts) };
  switch (span.kind) {
    case "tool": {
      const name = String(d.name);
      const args = d.arguments ?? {};
      if (!result)
        return {
          name,
          ...at,
          arguments: args,
          call_id: id,
          parent_call_id: parent,
          metadata,
          type: "tool_call",
        };
      block.input_hash = canonicalHash(args);
      return {
        name,
        ...at,
        call_id: id,
        result: d.result ?? null,
        error: d.error ?? null,
        metadata,
        type: "tool_result",
      };
    }
    case "model_call":
      return {
        model_id: String(d.model_id),
        ...at,
        input: d.input ?? null,
        output: d.output ?? null,
        input_tokens: Math.trunc(Number(d.input_tokens ?? 0)),
        output_tokens: Math.trunc(Number(d.output_tokens ?? 0)),
        cost_usd: Number(d.cost_usd ?? 0),
        latency_ms:
          end !== null && d.latency_ms === undefined
            ? latencyMs(start, end)
            : Math.trunc(Number(d.latency_ms ?? 0)),
        toolset_ref: d.toolset_ref ?? null,
        tools_offered: d.tools_offered ?? null,
        requested_tool_calls: d.requested_tool_calls ?? null,
        metadata,
        type: "model_call",
      };
    case "retrieval":
      return {
        source: String(d.source),
        ...at,
        query: String(d.query ?? ""),
        documents: d.documents ?? [],
        metadata,
        type: "retrieval",
      };
    case "guardrail":
      return {
        name: String(d.name),
        verdict: String(d.verdict),
        ...at,
        reason: d.reason ?? null,
        metadata,
        type: "guardrail",
      };
    case "final_output":
      return { ...at, text: String(d.text ?? ""), metadata, type: "final_output" };
    case "error":
      return {
        message: String(d.message),
        ...at,
        category: d.category ?? null,
        metadata,
        type: "error",
      };
    default:
      throw new TypeError("unknown span kind");
  }
}

function events(tree: SpanTree): TraceEvent[] {
  const points: Point[] = [];
  for (const span of tree) {
    points.push({ span, ts: span.start, order: span.startOrder, result: false });
    if (span.kind === "tool")
      points.push({
        span,
        ts: span.end ?? span.start,
        order: span.endOrder ?? span.startOrder,
        result: true,
      });
  }
  return points.sort((a, b) => a.ts - b.ts || a.order - b.order).map(event);
}

interface BuildOptions extends Partial<Identity> {
  suite: string;
  agentInput: JsonValue;
  codeVersion?: string | undefined;
  captureId?: string;
  createdAt?: string;
  runId?: string;
  promptId?: string;
  exampleId?: string;
  role?: string;
  redact?: Redactor | null;
}

export function buildCapture(tree: SpanTree, options: BuildOptions): CaptureEnvelope {
  const {
    suite,
    agentInput,
    conversation_id = null,
    turn_index = null,
    parent_capture_id = null,
  } = options;
  const id = options.captureId ?? `cap_${seams.randomHex(16)}`;
  // Deduplication uses the original input. Tool replay uses the masked arguments actually written.
  const hash = canonicalHash(
    conversation_id === null
      ? agentInput
      : { agent_input: agentInput, conversation_id, turn_index },
  );
  if (options.redact) redactTree(tree, options.redact);
  return {
    schema_version: SCHEMA_VERSION,
    capture_id: id,
    suite,
    input_hash: hash,
    code_version: options.codeVersion ?? "",
    created_at: options.createdAt ?? isoTimestamp(seams.now()),
    trace: {
      run_id: options.runId ?? id,
      prompt_id: options.promptId ?? suite,
      example_id: options.exampleId ?? id,
      role: options.role ?? "source",
      events: events(tree),
    },
    conversation_id,
    turn_index,
    parent_capture_id,
  };
}
