import { toUSVString } from "node:util";
import { canonicalJson, compareCodePoints, type JsonValue } from "../json/canonical.js";
import { toJsonValue } from "../json/coerce.js";
import { sha256Hex } from "../json/hash.js";
import { debug, guard } from "../safety.js";
import { isRecord } from "./shape.js";
import type { Toolset } from "./state.js";

/** One offered tool in the shape every provider's tools are normalised to. */
export type NormalizedTool = {
  readonly name: string;
  readonly description: string;
  readonly input_schema: JsonValue;
  readonly strict?: true;
};

/**
 * Content-address a normalised tool list: sort by name (stable), canonical JSON, SHA-256,
 * `sha256:` prefix. The same steps as the Python SDK, the CLI and the server's bundle spec.
 */
export function fingerprintTools(normalized: readonly NormalizedTool[]): string {
  for (const tool of normalized) {
    if (typeof tool?.name !== "string") throw new TypeError("a normalised tool needs a name");
  }
  const ordered = [...normalized].sort((a, b) => compareCodePoints(a.name, b.name));
  return `sha256:${sha256Hex(canonicalJson(ordered))}`;
}

function tool(
  source: Record<string, unknown>,
  schema: unknown,
  gemini = false,
): NormalizedTool | null {
  const { name, description } = source;
  if (typeof name !== "string" || !name) return null;
  const strict = !gemini && source.strict;
  const enabled = Array.isArray(strict)
    ? strict.length > 0
    : isRecord(strict)
      ? Object.keys(strict).length > 0
      : Boolean(strict);
  return {
    name: toUSVString(name),
    description: typeof description === "string" ? toUSVString(description) : "",
    input_schema: toJsonValue(schema ?? {}),
    ...(enabled ? { strict: true } : {}),
  };
}

/** Unknown entries invalidate the entire toolset. An empty toolset is valid. */
export function normalizeTools(raw: unknown): NormalizedTool[] | null {
  return guard("normalize tools", () => {
    const result: NormalizedTool[] = [];
    for (const entry of Array.isArray(raw) ? raw : [raw]) {
      if (!isRecord(entry)) return null;
      const nested = entry.type === "function" && isRecord(entry.function);
      if (nested || typeof entry.name === "string") {
        const source = nested ? entry.function : entry;
        if (!isRecord(source)) return null;
        // Flat OpenAI Responses and legacy functions carry parameters alongside name.
        const schema =
          nested || !Object.hasOwn(source, "input_schema")
            ? source.parameters
            : source.input_schema;
        const item = tool(source, schema);
        if (!item) return null;
        result.push(item);
        continue;
      }
      const declarations = entry.functionDeclarations ?? entry.function_declarations;
      if (!Array.isArray(declarations)) return null;
      for (const declaration of declarations) {
        if (!isRecord(declaration)) return null;
        const item = tool(declaration, declaration.parameters, true);
        if (!item) return null;
        result.push(item);
      }
    }
    return result;
  });
}

export function resolveToolset(raw: unknown): Toolset | null {
  return guard("resolve toolset", () => {
    const tools = normalizeTools(raw);
    if (!tools) {
      debug(
        Array.isArray(raw)
          ? `unrecognized tool list of length ${raw.length}`
          : "unrecognized toolset",
      );
      return null;
    }
    return { tools, fingerprint: fingerprintTools(tools) };
  });
}
