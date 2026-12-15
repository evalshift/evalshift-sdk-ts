import type { JsonValue } from "../json/canonical.js";
import { toJsonValue } from "../json/coerce.js";
import { guard } from "../safety.js";
import { isRecord } from "./shape.js";

export const snapshot = toJsonValue;

/** JS parameter names can change during bundling. Preserve one options object, or the argument list. */
export function bindArguments<A extends unknown[]>(
  args: readonly [...A],
  override?: (...args: NoInfer<A>) => Record<string, unknown>,
): Record<string, JsonValue> {
  if (override) {
    const mapped = guard("map capture arguments", () => {
      const result = snapshot(override(...args));
      if (!isRecord(result)) throw new TypeError("expected an argument object");
      return result;
    });
    if (mapped) return mapped;
  }
  if (!args.length) return {};
  const single = args[0];
  if (
    args.length === 1 &&
    guard("inspect capture arguments", () => {
      if (!isRecord(single)) return false;
      const proto = Object.getPrototypeOf(single);
      return proto === null || proto === Object.prototype;
    })
  ) {
    const result = snapshot(single);
    if (isRecord(result)) return result;
  }
  return { args: args.map(snapshot) };
}
