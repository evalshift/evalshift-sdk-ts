import type { JsonValue } from "../json/canonical.js";
export type SpanKind = "model_call" | "tool" | "retrieval" | "guardrail" | "final_output" | "error";
export type Fields = Record<string, JsonValue>;
export interface Span {
  kind: SpanKind;
  id: string;
  start: number;
  startOrder: number;
  parent: string | null;
  end: number | null;
  endOrder: number | null;
  data: Fields;
  metadata: Fields;
}
export class SpanTree {
  ended = false;
  readonly spans: Span[] = [];
  private order = 0;
  [Symbol.iterator]() {
    return this.spans.values();
  }
  open(
    kind: SpanKind,
    id: string,
    start: number,
    data: Fields = {},
    parent: string | null = null,
    metadata: Fields = {},
  ): Span {
    const span = {
      kind,
      id,
      start,
      startOrder: ++this.order,
      parent,
      end: null,
      endOrder: null,
      data: { ...data },
      metadata: { ...metadata },
    };
    this.spans.push(span);
    return span;
  }
  close(span: Span, end: number, update: Fields = {}): void {
    span.end = end;
    span.endOrder = ++this.order;
    span.data = { ...span.data, ...update };
  }
  isPersistable(): boolean {
    return this.spans.some((span) => span.kind === "model_call");
  }
}
