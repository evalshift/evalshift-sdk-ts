import { requireSinkReady } from "../config.js";
import { guard } from "../safety.js";
import { seams } from "../seams.js";
import { bindArguments, snapshot } from "./arguments.js";
import { errorData, observe } from "./lifecycle.js";
import { currentParent, currentTree, useParent } from "./state.js";

export interface ToolOptions<A extends unknown[] = unknown[]> {
  name?: string | undefined;
  arguments?: ((...args: A) => Record<string, unknown>) | undefined;
}

/** Record arguments, result or error when the tool runs inside an active session. */
export function tool<This, A extends unknown[], R>(
  options: ToolOptions<NoInfer<A>> | string,
  fn: (this: This, ...args: A) => R,
): (this: This, ...args: A) => R {
  const { name = fn.name, arguments: map } =
    typeof options === "string" ? { name: options } : options;
  if (!name) throw new TypeError("An anonymous tool requires a name");
  requireSinkReady();
  return function (this: This, ...args: A): R {
    const tree = currentTree();
    if (!tree) return fn.apply(this, args);
    const span = guard("open tool span", () =>
      tree.open(
        "tool",
        `call_${seams.randomHex(16)}`,
        seams.now(),
        { name, arguments: bindArguments<A>(args, map) },
        currentParent(),
      ),
    );
    if (!span) return fn.apply(this, args);
    return useParent(span.id, () =>
      observe(
        () => fn.apply(this, args),
        (outcome) => {
          tree.close(
            span,
            seams.now(),
            outcome.ok
              ? { result: snapshot(outcome.value) }
              : { result: null, error: errorData(outcome.error).message },
          );
        },
      ),
    );
  };
}
