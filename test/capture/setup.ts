import type { TestContext } from "node:test";
import { configure, resetConfig } from "../../src/config.js";
import { withSeams } from "../../src/seams.js";
import { MemorySink } from "../../src/sinks/memory.js";
import { temp } from "../temp.js";

export const options = { suite: "test", tools: [], redact: false };
export function recording<T>(
  t: TestContext,
  fn: (sink: MemorySink, env: Record<string, string>) => T,
): T {
  const env: Record<string, string> = { EVALSHIFT_CAPTURE: "1", EVALSHIFT_DIR: temp(t) };
  const sink = new MemorySink();
  t.after(() => withSeams({ env: () => ({}) }, resetConfig));
  return withSeams({ env: () => env }, () => {
    resetConfig();
    configure({ sink, dedup: false, maxCaptures: null });
    return fn(sink, env);
  });
}
