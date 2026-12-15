import { toUSVString } from "node:util";
import type { JsonValue } from "./canonical.js";

function visit(value: unknown, path: WeakSet<object>): JsonValue {
  switch (typeof value) {
    case "string":
      return toUSVString(value);
    case "boolean":
      return value;
    case "number":
      return Number.isFinite(value) ? value : null;
    case "bigint":
      return value.toString();
    case "object":
      break;
    default:
      return null;
  }
  if (value === null) return null;
  if (path.has(value)) return "[Circular]";
  path.add(value);
  try {
    if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value.toISOString();
    if (value instanceof Error)
      return { name: toUSVString(value.name), message: toUSVString(value.message) };
    if (ArrayBuffer.isView(value) || value instanceof ArrayBuffer)
      return `<${value.byteLength} bytes>`;
    if (value instanceof Map) {
      return Object.fromEntries(
        Array.from(value, ([k, v]) => [toUSVString(String(k)), visit(v, path)]),
      );
    }
    if (value instanceof Set) return Array.from(value, (v) => visit(v, path));
    if ("toJSON" in value && typeof value.toJSON === "function") return visit(value.toJSON(), path);
    if (Array.isArray(value)) {
      return Array.from(
        { length: value.length },
        (_, index) => property(value, index, path) ?? null,
      );
    }
    const entries: [string, JsonValue][] = [];
    for (const key of Object.keys(value)) {
      const item = property(value, key, path);
      if (item !== undefined) entries.push([toUSVString(key), item]);
    }
    return Object.fromEntries(entries);
  } catch {
    // Includes hostile proxies and throwing toJSON implementations.
    return null;
  } finally {
    path.delete(value);
  }
}

function property(
  value: object,
  key: string | number,
  path: WeakSet<object>,
): JsonValue | undefined {
  try {
    const item: unknown = Reflect.get(value, key);
    if (item === undefined || typeof item === "function" || typeof item === "symbol")
      return undefined;
    return visit(item, path);
  } catch {
    return null;
  }
}

/** Snapshot at record time. Only ancestors count as cycles, so shared values are copied twice. */
export function toJsonValue(value: unknown): JsonValue {
  return visit(value, new WeakSet());
}
