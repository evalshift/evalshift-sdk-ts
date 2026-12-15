import type { JsonValue } from "../json/canonical.js";
import { toJsonValue } from "../json/coerce.js";
import { debug, guard } from "../safety.js";
import { isRecord } from "./shape.js";

/** Only replay settings belong here. These keys bypass payload redaction. */
export const GENERATION_KEYS: readonly string[] = Object.freeze([
  "temperature",
  "top_p",
  "response_mime_type",
  "response_schema",
  "response_format",
  "max_output_tokens",
  "max_tokens",
  "tool_choice",
  "parallel_tool_calls",
  "tool_config",
]);

export function sanitizeGenerationConfig(config: unknown): Record<string, JsonValue> | null {
  return guard("sanitize generation config", () => {
    if (!isRecord(config)) return null;
    const out: Record<string, JsonValue> = {};
    for (const key of GENERATION_KEYS) {
      if (!Object.hasOwn(config, key)) continue;
      const value = config[key];
      if (value != null) out[key] = toJsonValue(value);
    }
    if (Object.keys(config).some((key) => !GENERATION_KEYS.includes(key)))
      debug("dropped unsupported generation settings");
    return Object.keys(out).length ? out : null;
  });
}
