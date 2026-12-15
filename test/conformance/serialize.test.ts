import assert from "node:assert/strict";
import { type Fields, type Span, type SpanKind, SpanTree } from "../../src/capture/span.js";
import { defaultRedactor } from "../../src/redaction/defaults.js";
import { buildCapture } from "../../src/trace/serialize.js";
import { runFamily } from "./harness.js";

interface Operation {
  op: string;
  span: string;
  ts: number;
  kind: SpanKind;
  data?: Fields;
  parent?: string;
  metadata?: Fields;
  update?: Fields;
}
runFamily("serialize", {
  adapters: {
    build_envelope: ({ ops, agent_input_json, redact, ...options }) => {
      const tree = new SpanTree();
      const spans = new Map<string, Span>();
      for (const op of ops as Operation[]) {
        if (op.op === "open")
          spans.set(op.span, tree.open(op.kind, op.span, op.ts, op.data, op.parent, op.metadata));
        else {
          const span = spans.get(op.span);
          assert.ok(span);
          tree.close(span, op.ts, op.update);
        }
      }
      return buildCapture(tree, {
        suite: String(options.suite ?? "support"),
        codeVersion: String(options.code_version ?? ""),
        agentInput: JSON.parse(String(agent_input_json)),
        captureId: "cap_00000000000000000000000000000001",
        createdAt: "2026-06-16T12:00:05+00:00",
        redact: redact ? defaultRedactor : null,
        conversation_id: (options.conversation_id as string) ?? null,
        turn_index: (options.turn_index as number) ?? null,
        parent_capture_id: (options.parent_capture_id as string) ?? null,
      });
    },
  },
});
