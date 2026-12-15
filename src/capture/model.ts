import { currentConfig } from "../config.js";
import { failOpen, guard } from "../safety.js";
import { seams } from "../seams.js";
import { writeToolset } from "../sinks/toolset.js";
import { snapshot } from "./arguments.js";
import { sanitizeGenerationConfig } from "./generation.js";
import { observe } from "./lifecycle.js";
import { normalizeRequestedToolCalls } from "./requested.js";
import type { Fields, SpanTree } from "./span.js";
import { currentParent, currentToolset, currentTree } from "./state.js";
import { resolveToolset } from "./toolset.js";

export interface ModelCallOptions {
  modelId: string;
  /** null inherits the current session's tools. [] explicitly offers no tools. */
  tools: unknown;
  input?: unknown;
  generationConfig?: Record<string, unknown> | undefined;
}
export interface ModelUsage {
  inputTokens?: number | undefined;
  outputTokens?: number | undefined;
  costUsd?: number | undefined;
}
export interface RecordModelCallOptions extends ModelCallOptions, ModelUsage {
  output?: unknown;
  requestedToolCalls?: unknown;
  latencyMs?: number | undefined;
}
export interface ModelCallRecorder {
  addText(text: string): void;
  setUsage(usage: ModelUsage): void;
  setRequestedToolCalls(calls: unknown): void;
  setGenerationConfig(config: Record<string, unknown>): void;
}

function stampTools(data: Fields, tools: unknown) {
  const set = tools === null ? currentToolset() : resolveToolset(tools);
  if (!set) return;
  data.tools_offered = set.tools.map((t) => t.name);
  const sink = currentConfig().sink;
  // The configured sink can come from the other module format or another SDK install.
  const base = sink && "base" in sink && typeof sink.base === "string" ? sink.base : null;
  const ref = writeToolset(base, set.tools, set.fingerprint);
  if (ref) data.toolset_ref = ref;
}
function setGeneration(metadata: Fields, value: unknown) {
  const settings = sanitizeGenerationConfig(value);
  if (settings) metadata.generation_config = settings;
}
function setRequested(data: Fields, value: unknown) {
  const requested = normalizeRequestedToolCalls(value);
  if (requested) data.requested_tool_calls = snapshot(requested);
}
function usageFields(usage: ModelUsage): Fields {
  return {
    input_tokens: usage.inputTokens ?? 0,
    output_tokens: usage.outputTokens ?? 0,
    cost_usd: usage.costUsd ?? 0,
  };
}
function openModel(tree: SpanTree, options: ModelCallOptions) {
  const data: Fields = { model_id: options.modelId, input: snapshot(options.input) };
  const metadata: Fields = {};
  failOpen("record toolset", () => stampTools(data, options.tools));
  failOpen("record generation settings", () => setGeneration(metadata, options.generationConfig));
  return tree.open(
    "model_call",
    `mc_${seams.randomHex(16)}`,
    seams.now(),
    data,
    currentParent(),
    metadata,
  );
}

/** Record a completed model request in the active session, if any. */
export function recordModelCall(call: RecordModelCallOptions): void {
  const tree = currentTree();
  if (!tree) return;
  failOpen("record model call", () => {
    const span = openModel(tree, call);
    const update: Fields = { output: snapshot(call.output), ...usageFields(call) };
    if (call.latencyMs != null) update.latency_ms = call.latencyMs;
    setRequested(update, call.requestedToolCalls);
    tree.close(span, span.start, update);
  });
}

const inert: ModelCallRecorder = Object.freeze({
  addText() {},
  setUsage() {},
  setRequestedToolCalls() {},
  setGenerationConfig() {},
});
/** Collect streamed text and usage as one call, retaining partial output on failure. */
export function modelCall<T>(options: ModelCallOptions, fn: (call: ModelCallRecorder) => T): T {
  const tree = currentTree();
  if (!tree) return fn(inert);
  const span = guard("open model call", () => openModel(tree, options));
  if (!span) return fn(inert);
  const parts: string[] = [];
  let active = true;
  const recorder: ModelCallRecorder = {
    addText(text) {
      if (active && typeof text === "string") parts.push(text);
    },
    setUsage(usage) {
      if (active) failOpen("record usage", () => Object.assign(span.data, usageFields(usage)));
    },
    setRequestedToolCalls(calls) {
      if (active) failOpen("record requested tools", () => setRequested(span.data, calls));
    },
    setGenerationConfig(config) {
      if (active)
        failOpen("record generation settings", () => setGeneration(span.metadata, config));
    },
  };
  return observe(
    () => fn(recorder),
    () => {
      active = false;
      tree.close(span, seams.now(), { output: parts.join("") });
    },
  );
}
