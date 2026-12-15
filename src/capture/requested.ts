import { toUSVString } from "node:util";
import type { JsonValue } from "../json/canonical.js";
import { toJsonValue } from "../json/coerce.js";
import { debug, guard } from "../safety.js";
import { isRecord } from "./shape.js";

export interface RequestedToolCall {
  readonly name: string;
  readonly arguments: JsonValue;
  readonly call_id: string | null;
}

function argumentsObject(value: unknown, parse: boolean): JsonValue {
  if (parse && typeof value === "string") {
    if (!value.trim()) return {};
    try {
      value = JSON.parse(value);
    } catch {
      debug("requested tool arguments were not valid JSON");
      return {};
    }
  }
  if (isRecord(value)) {
    const json = toJsonValue(value);
    if (isRecord(json)) return json;
  }
  if (value != null) debug("requested tool arguments were not an object");
  return {};
}

function call(name: unknown, args: unknown, id: unknown, parse = false): RequestedToolCall | null {
  if (typeof name !== "string" || !name) {
    debug("requested tool call has no usable name");
    return null;
  }
  return {
    name: toUSVString(name),
    arguments: argumentsObject(args, parse),
    call_id: typeof id === "string" && id ? toUSVString(id) : null,
  };
}

function chat(choices: unknown[]): RequestedToolCall[] | null {
  if (!choices.length) return [];
  const first = choices[0];
  if (!isRecord(first) || !isRecord(first.message)) return null;
  const { tool_calls: entries, function_call: legacy } = first.message;
  if (entries == null) {
    if (legacy == null) return [];
    if (!isRecord(legacy)) return null;
    const item = call(legacy.name, legacy.arguments, null, true);
    return item ? [item] : null;
  }
  if (!Array.isArray(entries)) return null;
  const result = [];
  for (const entry of entries) {
    if (!isRecord(entry) || !isRecord(entry.function)) return null;
    const item = call(entry.function.name, entry.function.arguments, entry.id, true);
    if (!item) return null;
    result.push(item);
  }
  return result;
}

function blocks(
  entries: unknown[],
  kind: "function_call" | "tool_use",
): RequestedToolCall[] | null {
  const result = [];
  for (const entry of entries) {
    if (!isRecord(entry) || entry.type !== kind) continue;
    const item =
      kind === "tool_use"
        ? call(entry.name, entry.input, entry.id)
        : call(entry.name, entry.arguments, entry.call_id, true);
    if (!item) return null;
    result.push(item);
  }
  return result;
}

function gemini(candidates: unknown[]): RequestedToolCall[] | null {
  if (!candidates.length) return [];
  const first = candidates[0];
  if (!isRecord(first) || !isRecord(first.content) || !Array.isArray(first.content.parts))
    return null;
  const result = [];
  for (const part of first.content.parts) {
    if (!isRecord(part)) continue;
    const fn = part.functionCall ?? part.function_call;
    if (fn == null) continue;
    if (!isRecord(fn)) return null;
    const item = call(fn.name, fn.args, fn.id);
    if (!item) return null;
    result.push(item);
  }
  return result;
}

/** A recognized response with zero calls is distinct from an unreadable response. */
export function extractRequestedToolCalls(response: unknown): RequestedToolCall[] | null {
  return guard("extract requested tool calls", () => {
    if (!isRecord(response)) return null;
    return (
      (Array.isArray(response.choices) ? chat(response.choices) : null) ??
      (Array.isArray(response.output) ? blocks(response.output, "function_call") : null) ??
      (Array.isArray(response.content) ? blocks(response.content, "tool_use") : null) ??
      (Array.isArray(response.candidates) ? gemini(response.candidates) : null)
    );
  });
}

/** For manual capture keep readable items, even when their siblings are invalid. */
export function normalizeRequestedToolCalls(value: unknown): RequestedToolCall[] | null {
  return guard("normalize requested tool calls", () => {
    if (!Array.isArray(value)) {
      if (value != null) debug("requested tool calls must be an array");
      return null;
    }
    const result = [];
    for (const entry of value) {
      if (!isRecord(entry) || typeof entry.name !== "string" || !entry.name) continue;
      result.push({
        name: toUSVString(entry.name),
        arguments: argumentsObject(entry.arguments, false),
        call_id: entry.call_id == null ? null : toUSVString(String(entry.call_id)),
      });
    }
    if (result.length !== value.length) debug("dropped unreadable requested tool calls");
    return value.length && !result.length ? null : result;
  });
}
