import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { observe } from "../capture/lifecycle.js";
import { ENV, withFreshConfig } from "../config.js";
import { withFreshRegistry } from "../hygiene/dedup.js";
import { withSeams } from "../seams.js";

export { resetConfig } from "../config.js";
export { type Logger, type Seams, withSeams } from "../seams.js";
export { MemorySink } from "../sinks/memory.js";

/** Run with capture enabled in an isolated temporary directory until the callback settles. */
export function withCaptureDir<T>(fn: (base: string) => T): T {
  const base = mkdtempSync(join(tmpdir(), "evalshift-"));
  const env = { [ENV.dir]: base, [ENV.capture]: "1" };
  return observe(
    () =>
      withSeams({ env: () => env }, () => withFreshConfig(() => withFreshRegistry(() => fn(base)))),
    () => rmSync(base, { recursive: true, force: true }),
  );
}
